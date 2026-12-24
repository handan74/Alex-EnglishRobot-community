using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Alex.Native;

internal sealed record Detail(string Title,string Text,long Id=0,string Meta="",string Action="",string Key="",bool On=false,
    bool Mine=false,string Day="",string Platform="",string Media="",string Highlight="",bool Anchor=false)
{
    public Microsoft.UI.Xaml.HorizontalAlignment Side=>Mine?Microsoft.UI.Xaml.HorizontalAlignment.Right:Microsoft.UI.Xaml.HorizontalAlignment.Left;
    public Microsoft.UI.Xaml.Visibility MyVisibility=>Mine?Microsoft.UI.Xaml.Visibility.Visible:Microsoft.UI.Xaml.Visibility.Collapsed;
    public Microsoft.UI.Xaml.Visibility AlexVisibility=>!Mine?Microsoft.UI.Xaml.Visibility.Visible:Microsoft.UI.Xaml.Visibility.Collapsed;
    public Microsoft.UI.Xaml.Visibility AnchorVisibility=>Anchor?Microsoft.UI.Xaml.Visibility.Visible:Microsoft.UI.Xaml.Visibility.Collapsed;
    public Microsoft.UI.Xaml.Visibility DayVisible=>string.IsNullOrEmpty(Day)?Microsoft.UI.Xaml.Visibility.Collapsed:Microsoft.UI.Xaml.Visibility.Visible;
    public Microsoft.UI.Xaml.Visibility MediaVisible=>string.IsNullOrEmpty(Media)?Microsoft.UI.Xaml.Visibility.Collapsed:Microsoft.UI.Xaml.Visibility.Visible;
    public Microsoft.UI.Xaml.Visibility ContextVisible=>string.IsNullOrEmpty(Highlight)?Microsoft.UI.Xaml.Visibility.Collapsed:Microsoft.UI.Xaml.Visibility.Visible;
    public string DayLabel=>Day;
    public string Caption=>Title+"  ·  "+Platform+(string.IsNullOrEmpty(Meta)?"":"  ·  "+Meta);
    public Microsoft.UI.Xaml.Visibility ShowAction=>string.IsNullOrEmpty(Action)?Microsoft.UI.Xaml.Visibility.Collapsed:Microsoft.UI.Xaml.Visibility.Visible;
    public Microsoft.UI.Xaml.Visibility CanDelete=>Id>0?Microsoft.UI.Xaml.Visibility.Visible:Microsoft.UI.Xaml.Visibility.Collapsed;
}
internal sealed record UsageDay(string Day,long? Calls,long? Tokens,bool Partial);
internal sealed record UsageService(string Title,long Calls);
internal sealed class OperationError(string code) : Exception(code);
internal sealed record Snapshot(string? Edition, string? Instance, string? Label, bool Sandbox,
    bool Approved, string? Model, long Calls, long Failed, long? Tokens, string? Platform, Detail[]? Rows,
    bool Older,bool Newer,string? Revision,UsageDay[]? Trend,UsageService[]? Services,bool Partial,string? Updated,string? Cost,string? Learning,
    int Archive,int Notes,string? Pulse,string? Wx,string? Qq,int Recent,int Speech,string? File,JsonElement Payload);
internal sealed record Reply(int V, int Id, bool Ok, Snapshot? Value, string? Error);

internal sealed class HostClient : IAsyncDisposable
{
#if PERSONAL
    internal const string Edition = "Personal";
#else
    internal const string Edition = "Community";
#endif
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { MaxDepth = 32 };
    private readonly Process child;
    private readonly SemaphoreSlim channel = new(1,1);
    private byte[] frame = new byte[65536];
    private int counter;
    private string? instance;
    public event Action? Disconnected;
    public int Pid => child.Id;
    public int Count => counter;

    public bool Remote {get;}
    public bool Manager {get;}
    public HostClient(bool remote=false,bool manager=false)
    {
        Remote=remote||manager;Manager=manager;
        var root = AppContext.BaseDirectory;
        var start = new ProcessStartInfo(Path.Combine(root,"node.exe"), manager?"probe.mjs --manager":remote?"probe.mjs --cloud":"probe.mjs") {
            UseShellExecute=false, WorkingDirectory=Path.Combine(root,"core"),
            CreateNoWindow=true, RedirectStandardInput=true,
            RedirectStandardOutput=true, RedirectStandardError=true
        };
        start.Environment.Clear();
        foreach(var key in new[]{"SystemRoot","TEMP","TMP","USERPROFILE","LOCALAPPDATA","APPDATA"})
            start.Environment[key]=Environment.GetEnvironmentVariable(key);
        start.Environment["PATH"]=root+";"+Environment.SystemDirectory+";"+Path.Combine(Environment.SystemDirectory,"OpenSSH");
        start.Environment["WRANGLER_SEND_METRICS"]="false";
        child=new Process { StartInfo=start, EnableRaisingEvents=true };
        child.Exited+=(_,_)=>Disconnected?.Invoke();
        if(!child.Start())throw new IOException();
        _=child.StandardError.BaseStream.CopyToAsync(Stream.Null);
    }

    public async Task<string?> ConnectAsync(string? link=null)
    {
        var hello=await ReadAsync("hello");
        if(hello.Edition!=Edition || hello.Sandbox==Remote || hello.Instance!=(Remote?"cloud":"main"))throw new InvalidDataException();
        instance=hello.Instance;
        var grant=Remote?await ReadAsync("login",new{link}):await ReadAsync("fixtureApproval");
        if(!grant.Approved)throw new InvalidDataException();
        return Remote?new Uri(link!).Host:hello.Label;
    }

    public async Task<Snapshot> ReadAsync(string op, object? args=null)
    {
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(op=="logout"?4:op is "action" or "admin"?610:Remote?105:12));
        var ct=timeout.Token;
        await channel.WaitAsync(ct).ConfigureAwait(false);
        try {
            var id=++counter;
            var line=JsonSerializer.Serialize(new {v=1,edition=Edition,id,op,instance,args},Json)+"\n";
            var bytes=Encoding.UTF8.GetBytes(line);
            if(bytes.Length>65536)throw new OperationError("oversize");
            await child.StandardInput.BaseStream.WriteAsync(bytes,ct).ConfigureAwait(false);
            var offset=0;
            while(offset<16*1024*1024){
                if(offset==frame.Length)Array.Resize(ref frame,frame.Length*2);
                int size=await child.StandardOutput.BaseStream.ReadAsync(frame.AsMemory(offset),ct).ConfigureAwait(false);
                if(size==0)throw new EndOfStreamException();
                offset+=size;
                if(frame[offset-1]!=10)continue;
                var reply=JsonSerializer.Deserialize<Reply>(frame.AsSpan(0,offset),Json);
                if(reply is not {V:1} || reply.Id!=id)throw new InvalidDataException();
                if(!reply.Ok)throw new OperationError(reply.Error??"unavailable");
                if(reply.Value==null)throw new InvalidDataException();
                return reply.Value;
            }
            throw new InvalidDataException();
        } catch(OperationError){throw;} catch {
            if(!child.HasExited)child.Kill(true);
            throw;
        } finally {
            Array.Clear(frame);
            if(frame.Length>65536)frame=new byte[65536];
            channel.Release();
        }
    }

    public async ValueTask DisposeAsync()
    {
        using var limit=new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try {
            if(!child.HasExited)child.StandardInput.Close();
            await child.WaitForExitAsync(limit.Token);
        } catch(OperationCanceledException) {
            if(!child.HasExited)child.Kill(true);
            await child.WaitForExitAsync();
        } finally {child.Dispose();}
    }
}
