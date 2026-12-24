// WinUI runs in the bundled .NET runtime. Keep credentialed downloads and the
// original activation mutex in the launcher, outside the bot process.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class NativeHost {
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attr,string name);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr info,uint length);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    static IntPtr NewJob(){
        var job=CreateJobObject(IntPtr.Zero,null);
        if(job==IntPtr.Zero)throw new IOException();
        IntPtr buf=Marshal.AllocHGlobal(144);
        try{
            Marshal.Copy(new byte[144],0,buf,144);
            Marshal.WriteInt32(buf,16,0x2000);
            if(!SetInformationJobObject(job,9,buf,144))throw new IOException();
            return job;
        }catch{CloseHandle(job);throw;}
        finally{Marshal.FreeHGlobal(buf);}
    }
    static readonly string edition=UpdateCore.Personal?"Personal":"Community";
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    static ReleaseInfo offer;
    static bool staged,handshake,testCheck;
    static async Task<object> Command(string request,Action<string> write){
        if(request=="ready"&&!handshake){handshake=true;return null;}
        if(!handshake)throw new InvalidDataException();
        if(Launcher.Testing){
            if(request!="check")throw new InvalidDataException();
            testCheck=true;
            return new {current=UpdateCore.Current};
        }
        if(request.StartsWith("restart ",StringComparison.Ordinal)){
            string plan=request.Substring(8);
            try{
                var candidate=UpdateCore.Read(Launcher.Root,"staged.json");
                if(staged&&plan.Length<=4096&&candidate!=null&&candidate.Envelope==offer.Envelope&&UpdateCore.Launch(Launcher.Root,true,plan))
                    return new {scheduled=true};
            }catch{}
            return new {error="releaseInvalid"};
        }
        if(request=="authorize"&&UpdateCore.Personal){
            var credential=await Task.Run((Func<string>)Launcher.ReadGitLogin);
            if(String.IsNullOrEmpty(credential))return new {error="releaseAuth"};
            AppDomain.CurrentDomain.SetData(UpdateCore.TokenName,credential);
            request="check";
        }
        try{
            using(var client=new UpdateClient())
            using(var token=new CancellationTokenSource(request=="check"?40000:300000)){
                if(request=="check"){
                    staged=false;offer=null;
                    offer=await Task.Run(()=>client.Check(token.Token));
                    if(offer==null)return new {current=UpdateCore.Current};
                    return new {current=UpdateCore.Current,version=offer.version,notes=offer.notes};
                }
                if(offer!=null&&request=="stage "+offer.version){
                    await Task.Run(()=>client.Stage(Launcher.Root,offer,p=>write("progress "+p),token.Token));
                    staged=true;return new {staged=true};
                }
            }
        }catch(UpdateClient.Notice e){return new {error="releaseNotice",detail=e.Message};}
        catch(InvalidDataException){return new {error="releaseInvalid"};}
        catch(Exception){return new {error="releaseNetwork"};}
        throw new InvalidDataException();
    }

    static async Task<int> Run(Form splash,bool activating){
        await Task.Run((Action)Launcher.Extract);
        var dir=Launcher.Payload;
        var exe=Path.Combine(dir,"Alex-"+edition+"-WinUI-Probe.exe");
        var info=new ProcessStartInfo(exe,"--native"+(Launcher.Testing?" --self-test":"")){
            UseShellExecute=false,WorkingDirectory=dir,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,StandardOutputEncoding=Encoding.UTF8
        };
        info.EnvironmentVariables.Remove("ALEX_NATIVE_PLAN");
        if(activating){
            var plan=AppDomain.CurrentDomain.GetData(UpdateCore.Continuation) as string;
            if(!String.IsNullOrEmpty(plan))info.EnvironmentVariables["ALEX_NATIVE_PLAN"]=plan;
        }
        if(Launcher.Testing)info.EnvironmentVariables["LOCALAPPDATA"]=Launcher.Root;
        var job=NewJob();
        try{
            using(var child=Process.Start(info))
            using(var tray=new NotifyIcon())
            using(var menu=new ContextMenuStrip())
            using(var clock=new System.Windows.Forms.Timer{Interval=300}){
                if(!AssignProcessToJobObject(job,child.Handle)){child.Kill();throw new IOException();}
                var pipe=new StreamWriter(child.StandardInput.BaseStream,new UTF8Encoding(false)){AutoFlush=true};
                var sync=new object();
                Action<string> send=message=>{try{lock(sync)pipe.WriteLine(message);}catch(IOException){}catch(ObjectDisposedException){}};
                tray.Icon=splash.Icon;tray.Text="Alex "+edition;
                tray.ContextMenuStrip=menu;
                menu.Items.Add("打开 Alex",null,(s,e)=>send("wake"));
                menu.Items.Add("退出并停止本机机器人",null,(s,e)=>send("quit"));
                tray.DoubleClick+=(s,e)=>send("wake");
                clock.Tick+=(s,e)=>{if(Launcher.Wake.WaitOne(0))send("wake");};
                var reader=child.StandardOutput;
                string line;
                while((line=await reader.ReadLineAsync())!=null){
                    if(line.Length>4200)throw new InvalidDataException();
                    bool first=!handshake;
                    var result=await Command(line,send);
                    if(first&&handshake){
                        if(activating)UpdateCore.Confirm(Launcher.Root,Application.ExecutablePath);
                        splash.Hide();tray.Visible=!Launcher.Testing;clock.Start();
                    }
                    if(result!=null)send(json.Serialize(result));
                }
                tray.Visible=false;
                if(!child.WaitForExit(12000)||child.ExitCode!=0||!handshake||Launcher.Testing&&!testCheck)
                    throw new IOException("Native host stopped unexpectedly");
                if(Launcher.Testing&&!File.Exists(Path.Combine(dir,"result.json")))throw new IOException("Missing acceptance results");
                return 0;
            }
        }finally{CloseHandle(job);}
    }
    internal static int Start(bool activating){
        Application.SetCompatibleTextRenderingDefault(false);
        int result=1;
        using(var splash=new Form()){
            splash.Text="Alex "+edition;
            splash.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            splash.FormBorderStyle=FormBorderStyle.None;
            splash.ControlBox=false;splash.StartPosition=FormStartPosition.CenterScreen;
            splash.ClientSize=new Size(360,104);
            bool dark=Object.Equals(Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1),0);
            splash.BackColor=dark?Color.FromArgb(16,25,22):Color.FromArgb(241,245,241);
            splash.ForeColor=dark?Color.FromArgb(156,227,200):Color.FromArgb(20,82,65);
            splash.Controls.Add(new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,
                Text="Alex   ·   正在启动",Font=new Font("Microsoft YaHei UI",13,FontStyle.Bold)});
            if(Launcher.Testing){splash.ShowInTaskbar=false;splash.Opacity=0;}
            splash.Shown+=async(s,e)=>{
                try{result=await Run(splash,activating);}
                catch(Exception ex){
                    if(Launcher.Testing)File.WriteAllText(Path.Combine(Launcher.Root,"failure.txt"),ex.ToString());
                    else MessageBox.Show("Alex 无法正常启动或已意外关闭。请确认磁盘空间和当前用户的目录权限，再重新启动。","Alex "+edition);
                }
                splash.Close();
            };
            Application.Run(splash);
        }
        return result;
    }
}
