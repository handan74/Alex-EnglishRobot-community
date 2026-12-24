using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Threading.Tasks;

namespace Alex.Native;

internal record Section(string Op,string Name,string Icon);
internal record Filter(string Q="",string Platform="",string Day="",long Before=0,long After=0,int Offset=0,long Around=0);

internal sealed class Workspace : INotifyPropertyChanged
{
    public Section[] Sections {get;}=[
        new("dashboard","仪表盘","\uE80F"), new("history","聊天记录","\uE8BD"),
        new("memory","记忆","\uE8A4"), new("profile","资料","\uE77B"),
        new("settings","机器人设置","\uE713"), new("backup","备份与恢复","\uE896")
    ];
    public string Title=>Sections[selected].Name;
    public string? Label {get;private set;}
    public string Status {get; private set;}="正在启动…";
    public string ActionLabel=>host==null?(Remote?"重新登录":"重新连接"):"刷新";
    public Snapshot? Data {get;private set;}
    public bool Loading {get;private set;}
    public bool Remote {get;private set;}
    public int Days {get;set;}=7;
    public Filter History {get;set;}=new();
    public Filter Memory {get;set;}=new();
    public event PropertyChangedEventHandler? PropertyChanged;
    public event Action? Cleared;
    private void Changed()=>PropertyChanged?.Invoke(this,new PropertyChangedEventArgs(null));
    private int selected,turn;
    private HostClient? host;
    private readonly Dictionary<int,(long At,object? Key,Task<Snapshot> Read)> reads=new();
    internal HostClient Client=>host??throw new InvalidOperationException();
    internal bool Connected=>host!=null;
    internal bool Managed=>host?.Manager==true;
    internal void Rename(string name){Label=name;Changed();}
    internal async Task AttachAsync(HostClient client,string label)
    {
        if(!client.Manager)throw new InvalidOperationException();
        await ResetAsync("正在读取机器人…");
        Remote=true;selected=0;Label=label;host=client;
        await SelectAsync(0);
    }
    internal async Task ManagerLostAsync(HostClient client)
    {
        if(host==client)await ResetAsync("后台已断开，请在机器人管理中重连。");
    }
    internal async Task ConnectAsync(string? link=null)
    {
        if(link==null&&!App.Testing)throw new InvalidOperationException();
        selected=0;
        Remote=link!=null;
        await ResetAsync(Remote?"正在验证一次性链接…":"正在自检…");
        HostClient? next=null;
        try {
            next=new HostClient(Remote);
            var context=System.Threading.SynchronizationContext.Current??throw new InvalidOperationException();
            next.Disconnected+=()=>context.Post(async _=>{
                if(host==next)await ResetAsync("后台连接已断开，显示内容已清除。");
            },null);
            Label=await next.ConnectAsync(link);
            host=next;
            await SelectAsync(selected);
        } catch {
            if(next!=null&&host!=next)await next.DisposeAsync();
            await ResetAsync(Remote?"登录失败。请检查网络并使用未打开过的新链接。":"自检未通过。");
        }
    }
    internal async Task ResetAsync(string message)
    {
        var previous=host;
        host=null;turn++;reads.Clear();Data=null;Loading=false;Label=null;Status=message;
        History=new();Memory=new();Days=7;
        Cleared?.Invoke();Changed();
        if(previous!=null&&!previous.Manager)await previous.DisposeAsync();
    }
    internal async Task LogoutAsync()
    {
        var current=host;
        var result="已退出登录。";
        try{if(current!=null)await current.ReadAsync("logout");}
        catch{result="已清除本机信息，无法确认云端退出。";}
        if(host==current)await ResetAsync(result);
    }
    internal async Task SaveAsync(string revision,object fields)
    {
        var client=Client;
        var result=await client.ReadAsync("saveProfile",new{revision,fields});
        if(host!=client)throw new OperationError("locked");
        reads.Clear();
        if(selected==3){Data=result;Status="资料已保存";Changed();}
    }
    internal void Invalidate(){reads.Clear();}
    internal async Task<Snapshot> ManageAsync(string op,object args)
    {
        var client=Client;
        var result=await client.ReadAsync(op,args);
        if(host!=client)throw new OperationError("locked");
        if(op!="preview"){
            reads.Clear();
            Memory=Memory with {Offset=0};
            History=History with {Before=0,After=0};
            await SelectAsync(selected,true);
        }
        return result;
    }
    internal async Task SelectAsync(int index,bool refresh=false)
    {
        int current=++turn;
        Loading=false;
        selected=index;
        var client=host;
        if(client==null){Data=null;Changed();return;}
        object? key=index switch {0=>Days,1=>History,2=>Memory,_=>null};
        var now=Stopwatch.GetTimestamp();
        if(!reads.TryGetValue(index,out var record)||!Equals(record.Key,key)||
          record.Read.IsCompleted&&(refresh||record.Read.IsFaulted||Stopwatch.GetElapsedTime(record.At).TotalSeconds>=20)){
            object? args=index switch{
                0=>new{days=Days},
                1=>new{History.Q,History.Platform,History.Day,History.Before,History.After,History.Around},
                2=>new{Memory.Q,Memory.Offset},
                _=>null
            };
            record=(now,key,client.ReadAsync(Sections[index].Op,args));
            reads[index]=record;
        }
        if(!record.Read.IsCompleted){Loading=true;Data=null;Status="正在读取…";Changed();}
        try {
            var value=await record.Read;
            if(current!=turn||client!=host)return;
            Loading=false;Data=value;
            Status=Remote?"已连接":"自检";
            Changed();
        }catch(OperationError error) when(error.Message!="locked"){
            if(current!=turn||client!=host)return;
            Loading=false;Data=null;Status="暂时无法读取，请刷新重试。";Changed();
        }catch{
            if(host==client)await ResetAsync("会话失效或连接中断，显示内容已清除。");
        }
    }
    internal void SetStressRows(Detail[] rows){
        Data=Data! with {Rows=rows};
        Changed();
    }
}
