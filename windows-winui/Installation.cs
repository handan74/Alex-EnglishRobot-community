using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Storage.Streams;

namespace Alex.Native;

public sealed partial class Shell
{
    private HostClient? admin;
    private JsonObject state=new(),init=new(),inventory=new(),configuration=new();
    private JsonObject draft {get=>configuration;set{configuration=value;reviewed=null;}}
    private bool working,cloudMode,sshMode,temporaryTicket;
    private string? account;
    private string BotId=>Str(inventory,"current");
    private JsonNode? Selected=>inventory["bots"]?.AsArray().FirstOrDefault(b=>Str(b,"id")==BotId);
    private string BotName=>!string.IsNullOrEmpty(Str(Selected,"label"))?Str(Selected,"label"):Str(Selected,"cloud","我的机器人");
    private string LocationName=>sshMode?"自建服务器":Flag(state,"cloud")?"Cloudflare":"本机";
    private bool Existing=>Flag(state,"cloud")||Flag(state,"active")||Flag(state,"saved");
    private static Button CopyCommand(string command){
        var button=new Button{Content="复制",VerticalAlignment=VerticalAlignment.Center};
        button.Click+=(_,_)=>{try{CopyText(command);button.Content="已复制";}catch{button.Content="复制失败";}};
        return button;
    }
    private static Grid CommandLine(string command){
        var grid=new Grid{ColumnSpacing=12};
        grid.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        grid.ColumnDefinitions.Add(new ColumnDefinition{Width=GridLength.Auto});
        var copy=CopyCommand(command);Grid.SetColumn(copy,1);
        var text=Info(command);text.IsTextSelectionEnabled=true;text.VerticalAlignment=VerticalAlignment.Center;
        grid.Children.Add(text);grid.Children.Add(copy);return grid;
    }
    private async Task<JsonObject> Admin(string route,object? data=null){
        if(admin==null){
            var current=admin=new HostClient(manager:true);
            current.Disconnected+=()=>DispatcherQueue.TryEnqueue(async()=>{
                if(admin!=current||exiting)return;
                admin=null;await model.ManagerLostAsync(current);
                await current.DisposeAsync();
                Notice.Text="管理进程已退出，可重新读取配置。";
            });
        }
        var reply=await admin.ReadAsync("admin",new{route,data=data??new{}});
        return JsonNode.Parse(reply.Payload.GetRawText())!.AsObject();
    }
    private Task<JsonObject> Control(string op,JsonObject? data=null){
        var request=data?.DeepClone().AsObject()??new();
        request["op"]=op;
        return Admin("control",request);
    }
    private static string Explain(Exception error)=>error.Message switch{
        "releaseNetwork"=>"更新源暂时不可用，请检查网络或仓库授权后重试。",
        "releaseAuth"=>"未找到有访问权限的本机 GitHub 登录，请检查 Git for Windows 账号。",
        "releaseInvalid"=>"更新签名或文件校验未通过，已停止更新。",
        "releaseNotice"=>"更新源暂无可用版本或未获得读取权限。",
        "serverMismatch"=>"自建服务器版别或身份不符，连接已停止。",
        "ticket"=>"登录凭证无效、过期或已使用。请重新申请。",
        "scanFailed"=>"未能完成扫码，请检查网络或尝试手动填写 QQ 凭据。",
        "planAuth" or "planExpired" or "planScope"=>"账号授权未完成或缺少权限。请重新授权或使用 API 密钥。",
        "planLimit"=>"当前账号已达到额度限制，请稍后重试或更换账号。",
        "probeFields" or "mediaFields" or "checkFields"=>"请核对服务地址、密钥和模型名称，只有语音合成可以设置音色。",
        "domain"=>"请确认 HTTPS 域名、绑定权限与功能依赖。",
        "wrongOwner"=>"身份和已有绑定不符，未更换账号。",
        "launcher"=>"请从完整的 Alex 客户端启动。",
        "cloudLogin"=>"未能找到云端账户，请重新授权登录。",
        "missing"=>"当前没有可用的机器人，请先完成绑定。",
        "noSettings"=>"未启用私人管理入口。请先配置 HTTPS 域名。",
        "deviceUpgrade"=>"部署版本较早，需要先升级。也可以使用一次性链接。",
        "deviceExpired"=>"授权已过期，请重新发起。",
        "protectedBot"=>"已有部署受保护，只能解除管理，无法删除。",
        "lifeChanged" or "cloudChanged" or "originalMismatch"=>"部署或实例已变化，已停止操作。请重新核对。",
        "sshFailed" or "noTunnel" or "sshBusy"=>"请检查 SSH 登录、服务器进程与本机 47821 端口。",
        "noTerminal"=>"需要在远端使用交互式终端启动 Alex。",
        "unpaired" or "pair"=>"请先在 QQ 私聊中完成配对。",
        "other" or "exists"=>"此通道已有配置。新增机器人请使用「新增机器人」。",
        "storage" or "lifeStorage"=>"无法安全访问该实例，请检查目录权限和运行中的客户端。",
        "planCloud"=>"云端部署需要 API 凭据。",
        "toolNetwork" or "wrangler"=>"部署依赖缺失或下载失败，请重新检查网络。",
        "lifeRemoteDone"=>"远端已经删除，本机清理未完成，请重新核对。",
        "cloudVerify"=>"未能确认云端变更结果，请先核对当前版本。",
        _=>"操作未完成，请核对当前配置和网络。"+(error is OperationError?("（"+error.Message+"）"):"")
    };
    private async Task SetupTask(Func<Task> action){
        if(working||exiting||privateDialog!=null||saving)return;
        working=true;ready=false;Setup.IsHitTestVisible=ModeButton.IsEnabled=QuickCheck.IsEnabled=false;
        RenderProgress();
        Notice.Text="正在处理…";
        try{await action();if(Notice.Text=="正在处理…")Notice.Text="已完成。";}
        catch(OperationCanceledException){Notice.Text="已取消。";}
        catch(Exception error){
            Notice.Text=Explain(error);
            if(Daily.Visibility==Visibility.Visible)Status.Text=Notice.Text;
        }
        finally{
            working=false;ready=Setup.IsHitTestVisible=ModeButton.IsEnabled=QuickCheck.IsEnabled=true;
            RenderProgress();
            if(closePending){closePending=false;Close();}
        }
    }
    private void SwitchPane(bool setup){
        UIElement next=setup?Setup:(UIElement)Daily;
        UIElement old=setup?Daily:(UIElement)Setup;
        old.Visibility=Visibility.Collapsed;
        next.Opacity=0; next.Visibility=Visibility.Visible;
        ModeButton.Content=setup?"日常管理":"安装与配置";
        var started=DateTime.UtcNow;
        var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(16)};
        timer.Tick+=(_,_)=>{
            var t=Math.Clamp((DateTime.UtcNow-started).TotalMilliseconds/180d,0,1);
            next.Opacity=1-Math.Pow(1-t,3);
            if(t>=1){timer.Stop();next.Opacity=1;}
        };
        timer.Start();
        RenderProgress();
    }
    private void ShowDaily()=>SwitchPane(false);
    private async Task ShowSetup(){
        SwitchPane(true);
        await SetupTask(async()=>{await Inspect();Notice.Text="选择运行位置，再配置模型和聊天平台。";});
    }
    private async Task Inspect(){
        init=await Admin("init");
        sshMode=Flag(init,"remote");
        inventory=await Admin("bots",new{op="list"});
        state=await Control("status");
        if(Existing)cloudMode=Flag(state,"cloud");
        DisplayInstall();
    }
    private void DisplayInstall(){
        InstallTitle.Text=Existing?BotName+"   ·   "+LocationName:sshMode?"在自建服务器上配置":cloudMode?"在 Cloudflare 上配置":"在本机配置";
        InstallHint.Text=Existing?Flag(state,"cloud")?"已保存 Worker 管理记录，进入前将核对身份。":
            Flag(state,"running")?"正在运行 · "+Str(state,"model"):"已保存或已停用，启动后可以管理。":"首次使用可先试聊。微信和 QQ 可以连接同一个机器人。";
        SetupInfo.Text=Existing?Flag(state,"cloud")?Str(state["deployment"],"target"):
            (Flag(state,"wx")?"微信已绑定":"微信未绑定")+"   ·   "+(Flag(state,"paired")?"QQ 已配对":Flag(state,"qq")?"QQ 待配对":"QQ 未绑定")+
            "   ·   "+(Flag(state,"persist")||Flag(state,"saved")?"本机受限存储":"临时运行"):
            "本机默认仅使用内存。云端可使用免费额度，模型和超额资源可能计费。";
        OpenBotButton.IsEnabled=Existing;
        CloudHost.IsEnabled=!sshMode;
    }
    private async Task StartManagement(){
        SwitchPane(true);cloudMode=true;
        await SetupTask(async()=>{
            await Inspect();
            if(Flag(state,"saved")&&!Flag(state,"active")){
                await Control("resumeSaved");await Inspect();
            }
            if(Flag(state,"cloud")||Flag(state,"running")){
                if(await ResumeDevice())return;
                Notice.Text="已找到机器人。进入日常管理时，在绑定私聊中确认这台设备。";
            }else Notice.Text=Existing?"机器人已停用。":"请选择运行位置。已有云端机器人也可以用一次性链接登录。";
        });
    }
    private async Task<bool> ResumeDevice(){
        JsonObject result;
        try{result=await Admin("desktop",new{op="resume"});}
        catch(OperationError error) when(error.Message=="wrangler"&&Flag(state,"cloud")){
            await EnsureCloud();
            result=await Admin("desktop",new{op="resume"});
        }
        if(!Flag(result,"approved"))return false;
        await Attach();return true;
    }
    private async Task Attach(bool once=false){
        temporaryTicket=once;
        Nav.SelectedIndex=0;
        await model.AttachAsync(admin!,BotName);
        ShowDaily();lockTimer.Start();
    }
    private async Task OpenBot(){
        if(model.Managed&&!temporaryTicket){ShowDaily();return;}
        if(!await MayLeaveAsync())return;
        await Inspect();
        if(!Existing){Notice.Text="请先完成绑定或选择已有部署。";return;}
        if(Flag(state,"cloud"))await EnsureCloud();
        else if(!Flag(state,"running")){
            if(!await Confirm("启动 "+BotName+"？","启动后恢复收信及已开启的提醒。","启动"))return;
            await Control(Flag(state,"active")?"start":"resume");
            await Inspect();
        }
        if(Flag(state,"qq")&&!Flag(state,"wx")&&!Flag(state,"paired")){
            await ShowPair(state);await Inspect();
            if(!Flag(state,"paired"))return;
        }
        if(await ResumeDevice())return;
        var prep=await Admin("desktop",new{op="prepare"});
        if(Flag(prep,"upgrade"))throw new OperationError("deviceUpgrade");
        var grant=await Admin("desktop",new{op="start"});
        var request=Str(grant,"id");
        bool accepted=false;
        try{
            var form=Form(Info("请在已绑定的微信或 QQ 私聊发送下面的指令。两分钟内有效，授权后设备可以自动进入。"),CommandLine("/approve "+Str(grant,"code")));
            if(!await Confirm("确认这台设备",form,"我已发送"))return;
            for(int i=0;i<12;i++){
                var answer=await Admin("desktop",new{op="poll",request});
                if(Flag(answer,"approved")){accepted=true;await Attach();return;}
                await Task.Delay(1100);
            }
            Notice.Text="暂未收到确认，请检查机器人是否在线。";
        }finally{if(!accepted)await Admin("desktop",new{op="cancel",request});}
    }
    private async void ModeClick(object sender,RoutedEventArgs e){
        if(!ready||saving||privateDialog!=null)return;
        if(Setup.Visibility!=Visibility.Visible)await ShowSetup();
        else if(model.Connected)ShowDaily();
        else await SetupTask(OpenBot);
    }
    private async void TicketClick(object sender,RoutedEventArgs e)=>await LoginChoice();
    private async Task LoginChoice(){
        if(!ready||working||!await MayLeaveAsync())return;
        if(!Flag(state,"running")||Flag(state,"cloud")){await LoginAsync();return;}
        var choice=Choices("凭证来源",0,"当前机器人 · "+BotName+"（ALX1 凭证）","其他云端机器人（完整 HTTPS 链接）");
        if(!await Confirm("一次性登录",choice,"继续"))return;
        if(choice.SelectedIndex==1){await LoginAsync();return;}
        await SetupTask(async()=>{
            var field=Secret("一次性凭证");
            if(!await Confirm("登录 "+BotName,Form(Info("在绑定私聊中发送以下指令，将 5 分钟内的 ALX1 凭证粘贴到这里。仅本次登录。"),CommandLine("/setting"),field),"登录"))return;
            var answer=await Admin("ticket",new{ticket=field.Password.Trim()});field.Password="";
            if(!Flag(answer,"approved"))throw new OperationError("ticket");
            await Attach(true);
        });
    }
    private async void OpenBotClick(object sender,RoutedEventArgs e)=>await SetupTask(OpenBot);
    private async void LocalClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        if(sshMode){await Admin("ssh",new{op="disconnect"});await ClearTarget();await Inspect();}
        if(Flag(state,"cloud")){await CreateBot();if(Flag(state,"cloud"))return;}
        if(cloudMode){draft=new();account=null;}
        cloudMode=false;DisplayInstall();
        Notice.Text="本机运行。选择微信或 QQ 继续。";
    });
    private async Task ClearTarget(){
        draft=new();reviewed=null;account=null;cloudMode=false;lockTimer.Stop();
        await model.ResetAsync("");Nav.SelectedIndex=0;
    }
    private async Task CreateBot(){
        if(!Existing){Notice.Text="当前已经是空白配置。";return;}
        if(!await MayLeaveAsync()||!await Confirm("新增机器人","已有实例保持原有绑定，后台运行的实例仍会继续收信。","新建独立配置"))return;
        await Admin("bots",new{op="create",from=BotId});await ClearTarget();await Inspect();
    }
    private async void NewBotClick(object sender,RoutedEventArgs e)=>await SetupTask(CreateBot);
    private async void ToggleClick(object sender,RoutedEventArgs e)=>await SetupTask(()=>Lifecycle("toggle"));
    private async Task Lifecycle(string action){
        if(!Existing){Notice.Text="当前是空白配置，请先绑定机器人。";return;}
        if(Flag(state,"cloud"))await EnsureCloud();
        var info=await Admin("bots",new{op="previewLife",from=BotId,to=BotId,action});
        var title=action=="toggle"?Flag(info,"stopped")?"启动":"停用":action=="remove"?"解除管理":"永久删除";
        var scope=action=="destroy"?"删除该实例及其存储的数据，无法撤销。其他实例和外部账号不会被删除。":
            action=="remove"?"保留远端部署或本机数据。本机常驻实例将停止运行。":"保留配置和数据，变更收信与提醒状态。";
        var body=Form(Info("目标  "+Str(info,"target")+"  "+Str(info,"host")+"  "+Str(info,"account")),Info(scope));
        var confirmation=new TextBox{Header="请输入 "+Str(info,"confirm")};
        if(action=="destroy")body.Children.Add(confirmation);
        if(!await Confirm(title+"机器人",body,title))return;
        if(action=="destroy"&&confirmation.Text!=Str(info,"confirm")){Notice.Text="确认内容不匹配，没有删除。";return;}
        await Admin("bots",new{op="confirmLife",action,from=BotId,to=BotId,ticket=Str(info,"ticket"),confirm=action=="destroy"?confirmation.Text:"",accept=true});
        await ClearTarget();await Inspect();Notice.Text="已完成"+title+"。";
    }
    private async void BotsClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        await Inspect();
        var bots=inventory["bots"]!.AsArray();
        var labels=bots.Select(b=>(Str(b,"label")==""?Str(b,"cloud",Flag(b,"saved")?"本机机器人":"新配置"):Str(b,"label"))+
            "  ·  "+(b?["cloud"]!=null?"Cloudflare":sshMode?"自建服务器":"本机")+(Flag(b,"parked")?" · 已移除":"")).ToArray();
        int current=Array.FindIndex(bots.ToArray(),b=>Str(b,"id")==BotId);
        var choose=Choices("机器人",current,labels);
        var action=Choices("操作",0,"切换或恢复","修改管理名称","启动或停用","保留数据并移除","永久删除");
        var name=new TextBox{Header="管理名称 · 留空恢复默认",MaxLength=32,Text=Str(Selected,"label")};
        choose.SelectionChanged+=(_,_)=>name.Text=Str(bots[choose.SelectedIndex],"label");
        if(!await Confirm("机器人管理",Form(choose,action,name,Info("管理名称不会改变聊天称呼。停用、移除或删除前请先切换到目标机器人。")),"继续"))return;
        var target=bots[choose.SelectedIndex];var to=Str(target,"id");
        if(action.SelectedIndex==1){
            await Admin("bots",new{op="rename",from=BotId,to,label=name.Text.Trim()});await Inspect();
            if(model.Managed&&to==BotId)model.Rename(BotName);
            return;
        }
        if(action.SelectedIndex==0){
            if(to==BotId||!await MayLeaveAsync())return;
            await Admin("bots",new{op=Flag(target,"parked")?"restore":"select",from=BotId,to});await ClearTarget();await Inspect();return;
        }
        if(to!=BotId){Notice.Text="请先切换到目标机器人。";return;}
        await Lifecycle(action.SelectedIndex switch{2=>"toggle",3=>"remove",_=>"destroy"});
    });
}
