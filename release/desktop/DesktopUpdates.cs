using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public sealed partial class Desktop {
    CancellationTokenSource checking;
    ReleaseInfo offer;
    bool installing,activating;
    ReleaseInfo PendingUpdate(){
        try{
            var item=UpdateCore.Read(root,"staged.json");
            if(item!=null&&UpdateCore.Newer(UpdateCore.Current,item.version)&&UpdateClient.Cached(root,item))return item;
        }catch{}
        return null;
    }
    void CancelUpdate(){
        if(checking!=null)checking.Cancel();
        checking=null;
        offer=null;
    }
    void UpdateMessage(string phase,string message="",int percent=0){
        if(closing||IsDisposed||Origin(view.CoreWebView2.Source)!=local)return;
        view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{
            kind="desktop-update",phase=phase,current=UpdateCore.Current,message=message,percent=percent,
            authorize=phase=="error"&&UpdateCore.Personal&&String.IsNullOrEmpty(UpdateCore.Credential),
            version=offer==null?"":offer.version,notes=offer==null?"":offer.notes,size=offer==null?0:offer.size
        }));
    }
    async void OnUpdate(string action){
        if(closing||installing||!ready)return;
        if(action=="update:cancel"){CancelUpdate();return;}
        if(checking!=null)return;
        string plan=null;
        if(action.StartsWith("update:install:")){
            plan=action.Substring("update:install:".Length);
            if(plan.Length>2048||offer==null)return;
            action="update:install";
        }
        if(action=="update:authorize"&&UpdateCore.Personal){
            if(test||!String.IsNullOrEmpty(UpdateCore.Credential))return;
            var task=new CancellationTokenSource();
            checking=task;
            UpdateMessage("checking");
            string value=await Task.Run((Func<string>)ReadGitLogin);
            if(checking!=task){task.Dispose();return;}
            checking=null;task.Dispose();
            if(String.IsNullOrEmpty(value)){
                UpdateMessage("error","未找到可用的 GitHub 登录。请在 Git for Windows 登录，或设置个人仓库只读令牌后重启。");
                return;
            }
            AppDomain.CurrentDomain.SetData(UpdateCore.TokenName,value);
            action="update:check";
        }
        if(action!="update:check"&&action!="update:download"&&action!="update:install")return;
        if(action!="update:check"&&offer==null)return;
        if(test){
            if(action=="update:check")UpdateMessage("current");
            return;
        }
        var operation=new CancellationTokenSource();
        var token=operation.Token;
        checking=operation;
        try{
            using(var client=new UpdateClient()){
                if(action=="update:check"){
                    operation.CancelAfter(25000);
                    offer=null;
                    UpdateMessage("checking");
                    var item=await Task.Run(()=>client.Check(token));
                    var pending=item==null?null:await Task.Run((Func<ReleaseInfo>)PendingUpdate);
                    if(checking!=operation)return;
                    offer=item;
                    UpdateMessage(item==null?"current":pending!=null&&item.Envelope==pending.Envelope?"ready":"available");
                }else if(action=="update:download"){
                    operation.CancelAfter(TimeSpan.FromMinutes(10));
                    var item=offer;
                    UpdateMessage("downloading");
                    IProgress<int> progress=new Progress<int>(p=>{
                        if(checking==operation)UpdateMessage("downloading","",p);
                    });
                    await Task.Run(()=>client.Stage(root,item,p=>{
                        operation.CancelAfter(TimeSpan.FromMinutes(10));
                        progress.Report(p);
                    },token));
                    if(checking==operation)UpdateMessage("ready");
                }else{
                    var expected=offer;
                    installing=true;
                    UpdateMessage("installing");
                    if(!await Task.Run(()=>{
                        var staged=UpdateCore.Read(root,"staged.json");
                        return staged!=null&&staged.Envelope==expected.Envelope&&UpdateCore.Launch(root,true,plan);
                    }))throw new InvalidDataException();
                    Quit();
                }
            }
        }catch(Exception ex){
            installing=false;
            if(checking!=operation||closing)return;
            string note=operation.IsCancellationRequested?"连接超时，请检查网络后重试。":
                ex is UpdateClient.Notice?ex.Message:
                ex is InvalidDataException?"更新签名或文件校验未通过，已停止更新。":
                ex is UnauthorizedAccessException?"无法写入更新目录，请检查本机目录权限。":
                action=="update:install"?"新版未能启动，已保留当前版本。":
                action=="update:download"?"下载中断，请检查网络和本机剩余空间后重试。":
                "暂时无法读取更新信息，请检查网络后重试。";
            UpdateMessage("error",note);
        }finally{
            if(checking==operation)checking=null;
            operation.Dispose();
        }
    }
    // Manual, personal-only. Use the machine-installed helper, never a repository's git config.
    static string ReadGitLogin(){
        try{
            var path=Microsoft.Win32.Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\GitForWindows","InstallPath",null) as string;
            if(String.IsNullOrEmpty(path)||!Path.IsPathRooted(path))return null;
            var helper=Path.Combine(path,@"mingw64\bin\git-credential-manager.exe");
            var start=new System.Diagnostics.ProcessStartInfo(helper,"get"){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=path,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
            };
            foreach(var key in new System.Collections.Generic.List<string>(System.Linq.Enumerable.Cast<string>(start.EnvironmentVariables.Keys)))
                if(key.StartsWith("GIT_",StringComparison.OrdinalIgnoreCase)||key.StartsWith("GCM_",StringComparison.OrdinalIgnoreCase))start.EnvironmentVariables.Remove(key);
            start.EnvironmentVariables["GCM_INTERACTIVE"]="never";
            start.EnvironmentVariables["GIT_TERMINAL_PROMPT"]="0";
            using(var helperProcess=System.Diagnostics.Process.Start(start)){
                var output=helperProcess.StandardOutput.ReadToEndAsync();
                helperProcess.BeginErrorReadLine();
                helperProcess.StandardInput.WriteLine("protocol=https\nhost=github.com\nusername="+UpdateCore.Repo.Split('/')[0]+"\n");
                helperProcess.StandardInput.Close();
                if(!helperProcess.WaitForExit(12000)){helperProcess.Kill();return null;}
                if(helperProcess.ExitCode!=0||!output.Wait(2000))return null;
                foreach(var line in output.Result.Split('\n'))
                    if(line.StartsWith("password=",StringComparison.Ordinal))return line.Substring(9).Trim();
            }
        }catch{}
        return null;
    }
    async Task FinishUpdate(){
        if(!activating)return;
        activating=false;
        try{
            await WaitFor(view.CoreWebView2,"sessionStorage.admin && !location.hash && document.getElementById('openUpdate') && document.getElementById('blocked').hidden","updated desktop");
            if(!closing){
                UpdateCore.Confirm(root,Application.ExecutablePath);
                var plan=AppDomain.CurrentDomain.GetData(UpdateCore.Continuation) as string;
                AppDomain.CurrentDomain.SetData(UpdateCore.Continuation,null);
                if(!String.IsNullOrEmpty(plan)&&Origin(view.CoreWebView2.Source)==local)
                    view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{kind="update-resume",plan=plan}));
            }
        }catch{
            if(!closing)MessageBox.Show(this,"新版未完成启动验证。下次打开原来的程序将使用先前版本。",title);
        }
    }
}
