using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private readonly bool launched=Environment.GetCommandLineArgs().Contains("--native");
    private StreamWriter? launcher;
    private TaskCompletionSource<JsonObject>? pending;
    private bool checking,quit;
    private async Task Listen(){
        if(!launched)return;
        using var reader=new StreamReader(Console.OpenStandardInput(),Encoding.UTF8);
        using var writer=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true};
        launcher=writer;
        try{
            await writer.WriteLineAsync("ready");
            while(await reader.ReadLineAsync() is string line){
                if(line=="wake"){AppWindow.Show();Activate();}
                else if(line=="quit"){quit=true;AppWindow.Show();Activate();Close();}
                else if(line.StartsWith("progress ")){
                    Notice.Text="正在下载更新  "+line.Substring(9)+"%";
                    if(Daily.Visibility==Visibility.Visible)Status.Text=Notice.Text;
                }
                else if(line.StartsWith("{"))pending?.TrySetResult(JsonNode.Parse(line)!.AsObject());
            }
        }catch(IOException){}
        finally{launcher=null;pending?.TrySetException(new IOException());if(!exiting){AppWindow.Show();Activate();}}
    }
    private async Task<JsonObject> LauncherCall(string request){
        if(launcher==null||pending!=null)throw new OperationError("launcher");
        var wait=pending=new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        try{
            await launcher.WriteLineAsync(request);
            var reply=await wait.Task.WaitAsync(TimeSpan.FromMinutes(6));
            if(reply["error"]!=null)throw new OperationError(Str(reply,"error"));
            return reply;
        }finally{pending=null;}
    }
    private async Task<JsonObject> CloudVersion(){
        await EnsureCloud();
        return await Control(Flag(state["deployment"],"legacy")?"cloudOriginal":"cloudVersion");
    }
    private async void ExplainModel(object sender,RoutedEventArgs e){
        if(!ready||privateDialog!=null||!model.Connected)return;
        var cloud=model.Managed&&Flag(state,"cloud");
        string detail="机器人返回了用量，但没有返回主模型名称。旧版服务可能没有这项信息，名称包含不支持的字符时也可能被隐藏。聊天和听音可以使用不同的模型。";
        if(!cloud){
            await Confirm("主模型信息",detail+"\n请在对应部署中核对运行设置或更新服务，再刷新仪表盘。","知道了");
            return;
        }
        await SetupTask(async()=>{
            if(!await Confirm("主模型信息",detail+"\n可核对当前 Worker 版本。核对不会更改部署或调用模型。","核对版本"))return;
            Status.Text="正在核对 Cloudflare 版本…";
            var live=await CloudVersion();
            var current=Str(live,"current");
            var target=Str(live,"target");
            if(target==""||target!=Str(state["deployment"],"target"))throw new OperationError("cloudChanged");
            if(Flag(live,"blocked")||current==Str(live,"build")){
                await Confirm("已核对 "+target,"当前版本 "+current+"。请核对 Worker 的 MODEL 配置及其名称格式。客户端无法读取加密的模型变量。","完成");
            }else{
                if(!await Confirm("已核对 "+target,"线上版本  "+(current==""?"未标记":current)+"\n内置版本  "+Str(live,"build")+"\n\n升级后可从用量接口读取有效的主模型名称。确认后将更新这个 Worker 并保留绑定和现有配置，收信可能短暂停顿。","确认升级"))return;
                Status.Text="正在更新并复核 Worker…";
                await UpgradeCloud(live);
            }
            if(model.Connected)await model.SelectAsync(0,true);
        });
    }
    private async Task UpgradeCloud(JsonObject? plan=null){
        var legacy=Flag(state["deployment"],"legacy");
        var live=await CloudVersion();
        var target=Str(live,"target");
        if(target==""||target!=Str(state["deployment"],"target")||Flag(live,"blocked")||Str(live,"snapshot")=="")throw new OperationError("cloudChanged");
        if(plan!=null&&new[]{"target","snapshot","revision","current"}.Any(k=>Str(plan,k)!=Str(live,k)))throw new OperationError("cloudChanged");
        if(Str(live,"current")==Str(live,"build")){Notice.Text="Worker 已与内置核心一致。";return;}
        if(plan==null&&!await Confirm("升级 "+target,"当前 "+Str(live,"current","原部署")+"   →   "+Str(live,"build")+"\n保留现有配置和绑定，升级前再次核对部署身份。","确认升级"))return;
        var done=await Control(legacy?"cloudOriginalUpgrade":"cloudUpgrade",Obj(new{confirm=target,revision=Str(live,"revision"),build=Str(live,"build"),snapshot=Str(live,"snapshot"),ticket=Str(live,"ticket")}));
        if(Str(done,"target")!=target||Str(done,"current")!=Str(live,"build"))throw new OperationError("cloudVerify");
        await Inspect();Notice.Text="云端版本已核对。";
    }
    private async void UpdateClick(object sender,RoutedEventArgs e){
        if(!ready||working||privateDialog!=null)return;
        if(checking){Notice.Text=Status.Text="正在检查更新，请稍候…";manualRequested=checkingManually=true;RenderProgress();return;}
        await CheckUpdates(false);
    }
    private bool manualRequested;
    private StackPanel ReleaseHistory(){
        var panel=Form(Subhead("v1.0.0  ·  Windows"),Info("新增六套主题色和自定义选色，支持跟随系统、浅色和深色。首次打开时提供接入指引。点击机器人名称即可切换，记忆和存档改为右侧开关。备份时检查密码并显示保存结果。"),
            Subhead("v0.6.3-rc.38"),Info("功能自检按项目显示结果、原因和处理入口。云端结合近七天调用汇总，可核对服务与调整平台开关。"),
            Subhead("v0.6.3-rc.37"),Info("聊天记录滚动加载，新增图标侧栏、等待动画和模型信息核对，移除示例入口。"),
            Subhead("v0.6.3-rc.36"),Info("WinUI 3 原生安装和日常管理、聊天气泡、用量明细、备份恢复与设备授权。"));
        if(init["releaseNotes"] is JsonArray entries)foreach(var entry in entries){
            if(Str(entry,"version")=="1.0.0")continue;
            panel.Children.Add(Subhead(Str(entry,"version")+"   "+Str(entry,"date")));
            if(entry?["items"] is JsonArray items)foreach(var item in items)panel.Children.Add(Info("• "+item));
        }
        return panel;
    }
    private async Task CheckUpdates(bool automatic){
        if(checking||App.Testing)return;
        checking=true;manualRequested=!automatic;
        try{
            if(!automatic){checkingManually=true;RenderProgress();Notice.Text="正在检查更新…";}
            JsonObject response;
            try{response=await LauncherCall("check");}
            catch(OperationError error) when(manualRequested&&error.Message!="releaseInvalid"){
                var panel=ReleaseHistory();panel.Children.Insert(0,Info(Explain(error)));
#if PERSONAL
                if(!await Confirm("检查更新",panel,"使用本机 GitHub 登录重试"))return;
                response=await LauncherCall("authorize");
#else
                await Confirm("检查更新",panel,"关闭");return;
#endif
            }
            var version=Str(response,"version");
            if(!manualRequested&&version=="")return;
            while(!exiting&&(!ready||working||privateDialog!=null||saving||!AppWindow.IsVisible))await Task.Delay(500);
            if(exiting)return;
            await SetupTask(async()=>{
                await Inspect();
                if(version!=""&&(Flag(init,"background")||Flag(state,"background")||Flag(state,"active")&&!Flag(state,"persist"))){
                    await Confirm("请先核对运行中的机器人","检测到后台或临时机器人。重启会中断收信，临时配置也会丢失，已暂停本次更新。");return;
                }
                var form=Form(Info("客户端  "+Str(response,"current")+"    ·    内置核心  "+Str(init,"version")),Info(version==""?"客户端已是最新版本。":"可更新至 "+version+"\n"+Str(response,"notes")));
                string server="";JsonObject? cloud=null;
                if(sshMode){
                    var remote=await Admin("ssh",new{op="serverCheck"});
                    server=Str(remote,"version");
                    form.Children.Add(Info("自建服务器  "+Str(remote,"current")+(server!=""?" → "+server:"")));
                }else if(Flag(state,"cloud")){
                    cloud=await CloudVersion();
                    form.Children.Add(Info("Cloudflare  "+Str(cloud,"target")+" · "+Str(cloud,"current","原部署")));
                    if(Flag(cloud,"blocked"))throw new OperationError("cloudChanged");
                    if(version==""&&Str(cloud,"build")==Str(cloud,"current"))cloud=null;
                }else if(Flag(state,"active")&&!Flag(state,"persist")&&version!=""){
                    await Confirm("请先处理临时机器人","重启会丢失仅保存在内存中的配置，已暂停更新。");return;
                }
                if(version==""&&cloud==null&&server==""){
                    form.Children.Add(ReleaseHistory());
                    await Confirm("版本信息",form,"完成");Notice.Text="检查完成。";return;
                }
                if(cloud!=null)form.Children.Add(Info("确认后将一并升级上述 Worker，保留绑定与配置。若部署发生变化将停止。"));
                if(version!="")form.Children.Add(Info("下载并验证签名后重启程序。本机常驻机器人会短暂离线。"));
                if(!await Confirm("检查更新",form,"确认更新")||!await MayLeaveAsync())return;
                if(version!="")await LauncherCall("stage "+version);
                if(server!=""){
                    var result=await Admin("ssh",new{op="serverInstall",confirm=server});
                    if(Str(result,"current")!=server)throw new OperationError("serverMismatch");
                    await Admin("ssh",new{op="disconnect"});await ClearTarget();await Inspect();
                    Notice.Text="服务器已更新，请重新连接 SSH。";
                }
                if(version==""){if(cloud!=null)await UpgradeCloud(cloud);return;}
                var plan=cloud==null?"":Convert.ToBase64String(Encoding.UTF8.GetBytes(Obj(new{target=Str(cloud,"target"),snapshot=Str(cloud,"snapshot"),revision=Str(cloud,"revision"),current=Str(cloud,"current"),version,until=DateTimeOffset.UtcNow.AddMinutes(10).ToUnixTimeSeconds()}).ToJsonString()));
                await LauncherCall("restart "+plan);
                dirty=false;quit=true;closePending=true;
            });
        }catch(Exception error){
            if(manualRequested){
                var message=Explain(error);
                Notice.Text=message;
                if(privateDialog==null)await Dialog("检查更新",message).ShowAsync();
            }
        }finally{checking=checkingManually=false;RenderProgress();}
    }
    private async Task ContinueUpdate(){
        if(!launched)return;
        var value=Environment.GetEnvironmentVariable("ALEX_NATIVE_PLAN");
        Environment.SetEnvironmentVariable("ALEX_NATIVE_PLAN",null);
        if(string.IsNullOrEmpty(value))return;
        await SetupTask(async()=>{
            var plan=value.StartsWith("{",StringComparison.Ordinal)?JsonNode.Parse(value)!.AsObject():JsonNode.Parse(Convert.FromBase64String(value))!.AsObject();
            if(value.StartsWith("{",StringComparison.Ordinal)){
                if(!Flag(plan,"cloud"))return;
                plan["until"]=plan["until"]!.GetValue<long>()/1000;
            }
            if(!Flag(state,"cloud")||Str(plan,"version")!=Str(init,"version")||plan["until"]!.GetValue<long>()<DateTimeOffset.UtcNow.ToUnixTimeSeconds())throw new OperationError("cloudChanged");
            await UpgradeCloud(plan);
        });
    }
}
