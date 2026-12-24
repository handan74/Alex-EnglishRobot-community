using System;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Automation;

namespace Alex.Native;

public sealed partial class Shell
{
    private static string WelcomeMarker=>Path.Combine(Path.GetDirectoryName(ThemeFile)!,"welcome-v1");
    private static bool KnownBot(JsonNode? bot)=>!Flag(bot,"parked")&&
        (Str(bot,"cloud")!=""||Flag(bot,"active")||Flag(bot,"saved"));
    private bool HasSavedRobots=>inventory["bots"]?.AsArray().Any(KnownBot)==true;

    private async Task FirstRun(){
        if(App.Testing||exiting||File.Exists(WelcomeMarker))return;
        try{
            var action=await Guide(true);
            try{
                Directory.CreateDirectory(Path.GetDirectoryName(WelcomeMarker)!);
                using var marker=File.Open(WelcomeMarker,FileMode.CreateNew,FileAccess.Write,FileShare.None);
            }catch(IOException){}catch(UnauthorizedAccessException){}
            await GuideAction(action);
        }catch(Exception ex){CheckStatus(Explain(ex));}
    }
    private async void GuideClick(object sender,RoutedEventArgs e){
        if(!ready||working||saving||privateDialog!=null)return;
        try{await GuideAction(await Guide(false));}
        catch(Exception ex){CheckStatus(Explain(ex));}
    }
    private async Task GuideAction(string action){
        if(action=="setup")await ShowSetup();
        if(action=="login")await LoginChoice();
        if(action=="open")await SetupTask(OpenBot);
        if(action=="switch")await SwitchMenu();
    }
    private static StackPanel GuideContent(bool known,bool connected,string label,bool local,bool ssh){
        var panel=Form();
        if(connected){
            panel.Children.Add(Subhead("已连接 "+label));
            panel.Children.Add(Info("直接进入日常管理。点击左上角名称可切换机器人，右上角可重新进入安装与配置。"));
        }else if(known){
            panel.Children.Add(Subhead("这台电脑已找到机器人"));
            panel.Children.Add(Info(label==""?"选择已有配置后继续，无需重新创建。":
                label+" · 选择「进入日常管理」。首次信任这台设备时，按提示在绑定的私聊中确认。"));
        }else{
            panel.Children.Add(Info("Alex 是你的英语聊天伙伴。微信和 QQ 可以接入同一个机器人，共享资料和记忆。"));
        }
        var steps=Form(Subhead("第一次配置"),
            Info("1    选择运行位置，使用 Cloudflare、本机或自建服务器。"),
            Info("2    打开「模型与试聊」，接入自己的模型，按需自检。模型服务可能计费。"),
            Info("3    绑定微信或 QQ。Cloudflare 先接微信，QQ 私聊按提示配对。随后进入日常管理。"));
        var returning=Form(Subhead("已经有 Alex？"),Info(
            "在绑定的微信或 QQ 私聊发送下面的指令。使用完整登录链接时，点安装页右下角「一次性登录」，无需先接管部署。"),CommandLine("/setting"),
            Info(ssh?"已连接服务器。收到单独的 ALX1 凭证时，先选择对应机器人，再粘贴凭证。":
                local?"本机收到单独的 ALX1 凭证时，请确认对应机器人正在运行。":
                "只有 ALX1 凭证时，先在原电脑启动机器人，或通过 SSH 连接所属服务器，再使用凭证。"),
            Info("换电脑后要长期管理云端部署，请选择 Cloudflare，登录原账户并核对已有 Worker。临时登录不会把部署加入本机列表。"));
        if(known||connected){panel.Children.Add(returning);panel.Children.Add(steps);}
        else{panel.Children.Add(steps);panel.Children.Add(returning);}
        return panel;
    }
    private async Task<string> Guide(bool first){
        var connected=model.Connected;
        var known=HasSavedRobots||Existing;
        var panel=GuideContent(known,connected,connected?model.Label??"Alex":Existing?BotName:"",Flag(state,"running"),sshMode);
        if(!first){
            panel.Children.Add(Subhead("其他常用私聊指令"));
            panel.Children.Add(CommandLine("/status"));panel.Children.Add(Info("检查连接状态"));
            panel.Children.Add(CommandLine("/help"));panel.Children.Add(Info("查看聊天帮助"));
        }
        panel.Children.Add(Info("关闭窗口后程序会留在托盘。可随时从顶部的书本图标重看指南。"));
        var next=connected?"":Existing?"open":known?"switch":"setup";
        var dialog=Dialog(first?known||connected?"欢迎回来":"欢迎使用 Alex":"新手指南",
            new ScrollViewer{Content=panel,MaxHeight=Math.Max(170,Root.ActualHeight-215),Padding=new Thickness(0,0,12,0)},
            connected?"继续使用":Existing?"进入日常管理":known?"选择机器人":"开始配置");
        dialog.Resources["ContentDialogMaxWidth"]=Math.Clamp(Root.ActualWidth-90,440,630);
        dialog.SecondaryButtonText=connected?"切换机器人":"一次性登录";
        dialog.CloseButtonText="关闭";
        var choice=await ShowPrivate(dialog);
        return choice==ContentDialogResult.Primary?next:choice==ContentDialogResult.Secondary?connected?"switch":"login":"";
    }

    private static string BotCaption(JsonNode? bot){
        var label=Str(bot,"label");
        if(label!="")return label;
        if(Str(bot,"cloud")!="")return Str(bot,"cloud");
        var id=Str(bot,"id");
        return (Flag(bot,"saved")?"常驻机器人":"临时机器人")+(id.Length>=6?" · "+id[^6..]:"");
    }
    private async void PickRobotClick(object sender,RoutedEventArgs e){
        if(!ready||working||saving||privateDialog!=null)return;
        try{await SwitchMenu();}
        catch(Exception error){CheckStatus(Explain(error));}
    }
    private StackPanel BotChoices(JsonArray bots,string current,Action<string> select){
        var panel=Form();
        foreach(var bot in bots.Where(KnownBot)){
            var id=Str(bot,"id");
            var title=BotCaption(bot);
            var host=Str(bot,"cloud")!=""?"Cloudflare":sshMode?"自建服务器":"本机";
            var line=new Grid{ColumnSpacing=10,Padding=new Thickness(2,4,2,4)};
            line.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
            line.ColumnDefinitions.Add(new ColumnDefinition{Width=GridLength.Auto});
            var label=Info(title);label.FontWeight=Microsoft.UI.Text.FontWeights.SemiBold;
            var tag=Info(host+(current==id?" · 当前":""));tag.FontSize=13;tag.VerticalAlignment=VerticalAlignment.Center;
            Grid.SetColumn(tag,1);line.Children.Add(label);line.Children.Add(tag);
            var button=new Button{Content=line,IsEnabled=current!=id,HorizontalAlignment=HorizontalAlignment.Stretch,HorizontalContentAlignment=HorizontalAlignment.Stretch,CornerRadius=new CornerRadius(9)};
            AutomationProperties.SetName(button,title+" · "+tag.Text);
            button.Click+=(_,_)=>select(id);
            panel.Children.Add(button);
        }
        if(panel.Children.Count==0)panel.Children.Add(Info("这里还没有保存的机器人。可以使用一次性登录，或在安装与配置中找回已有部署。"));
        else if(sshMode)panel.Children.Add(Info("当前显示已连接服务器上的机器人。断开 SSH 管理连接后可选择本机配置。"));
        return panel;
    }
    private async Task<string?> ShowRobotFlyout(){
        await Inspect();
        var flyout=new Flyout{Placement=FlyoutPlacementMode.BottomEdgeAlignedLeft,ShowMode=FlyoutShowMode.Standard};
        flyout.XamlRoot=Root.XamlRoot;
        var done=new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var panel=new StackPanel{Spacing=8,Width=330,Padding=new Thickness(4)};
        panel.Children.Add(Subhead("切换机器人"));
        panel.Children.Add(Info("选择后立即切换，微信和 QQ 仍使用同一个机器人的记忆。"));
        void Finish(string? value){ if(flyout.IsOpen)flyout.Hide(); done.TrySetResult(value); }
        var list=BotChoices(inventory["bots"]!.AsArray(),model.Managed?BotId:"",Finish);
        if(model.Connected&&!model.Managed)list.Children.Insert(0,Info("当前临时连接  ·  "+model.Label));
        panel.Children.Add(list);
        var actions=new Grid{ColumnSpacing=8,Margin=new Thickness(0,4,0,0)};
        actions.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        actions.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
        var login=new Button{Content="一次性登录",HorizontalAlignment=HorizontalAlignment.Stretch,CornerRadius=new CornerRadius(8)};
        var setup=new Button{Content="安装与配置",HorizontalAlignment=HorizontalAlignment.Stretch,CornerRadius=new CornerRadius(8)};
        login.Click+=(_,_)=>Finish("login"); setup.Click+=(_,_)=>Finish("setup");
        Grid.SetColumn(setup,1); actions.Children.Add(login); actions.Children.Add(setup); panel.Children.Add(actions);
        flyout.Content=panel; flyout.Closed+=(_,_)=>done.TrySetResult(null); flyout.ShowAt(BotSwitcher);
        return await done.Task;
    }
    private async Task SwitchMenu(){
        string? selected=null;
        await SetupTask(async()=>{
            selected=await ShowRobotFlyout();
            if(selected is "setup" or "login"||selected==null)return;
            if(!await MayLeaveAsync())return;
            var bot=inventory["bots"]!.AsArray().FirstOrDefault(n=>Str(n,"id")==selected);
            if(!KnownBot(bot))throw new OperationError("lifeChanged");
            var from=BotId;
            if(selected!=from)await Admin("bots",new{op="select",from,to=selected});
            if(model.Connected&&model.Remote&&!model.Managed)await model.LogoutAsync();
            SwitchPane(true); await ClearTarget(); await Inspect();
            if(BotId!=selected)throw new OperationError("lifeChanged");
            if(Flag(state,"saved")&&!Flag(state,"active")&&!sshMode){await Control("resumeSaved");await Inspect();}
            await OpenBot();
        });
        if(selected=="setup")await ShowSetup();
        if(selected=="login")await LoginChoice();
    }
}
