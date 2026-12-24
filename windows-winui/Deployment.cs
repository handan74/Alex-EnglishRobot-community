using System;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Storage.Pickers;
using Windows.Storage.Streams;

namespace Alex.Native;

public sealed partial class Shell
{
    private async Task EnsureCloud(){
        async Task<JsonObject> Wait(string op){
            var v=await Control(op);
            while(Str(v,"phase") is "checking" or "installing"){
                Notice.Text=Str(v,"phase")=="checking"?"正在核对 Cloudflare 工具…":"正在安装部署依赖…";
                await Task.Delay(600);
                v=await Control("cloudProgress");
            }
            return v;
        }
        if(Str(await Wait("cloudCheck"),"phase")=="ready")return;
        if(!await Confirm("安装 Cloudflare 部署工具","将从 npm 下载并核对项目指定版本的 Wrangler。仅安装到当前版本的本机工具目录。","一键安装"))throw new OperationCanceledException();
        var result=await Wait("cloudInstall");
        if(Str(result,"phase")!="ready")throw new OperationError(Str(result,"reason","wrangler"));
    }
    private async Task<bool> ChooseCloud(){
        await EnsureCloud();
        var method=Choices("Cloudflare 账户",0,"读取已登录账户","在浏览器授权登录");
        if(!await Confirm("查找已有部署",Form(method,Info("只查找同一版本的 Alex。找到后仍需确认，核对过程不会升级或重置机器人。")),"继续"))return false;
        var op=method.SelectedIndex==0?"cloudList":"cloudLogin";
        var list=await Control(op);
        if(Flag(state,"cloud")){
            var report=await Control("cloudInspect");
            Notice.Text="已核对  "+Str(report,"target")+"  ·  "+(Flag(report,"qq")?"已接入 QQ":"仅微信");
            await Confirm("部署已核对",Notice.Text+"\n"+(Flag(report,"linked")?"原部署仅允许检查与升级，保留原配置。":"可在运行设置中调整功能。"));
            return false;
        }
        var matches=list["matches"]?.AsArray()??new JsonArray();
        var accounts=list["accounts"]?.AsArray()??new JsonArray();
        var items=matches.Select(r=>"接管  "+Str(r,"target")+"   ·   "+Str(r,"current")+"   "+Str(r,"account"))
            .Concat(accounts.Select(a=>"新建  ·  "+Str(a,"name")+"   "+Str(a,"id")[^8..])).ToArray();
        if(items.Length==0)throw new OperationError("cloudLogin");
        var choice=Choices("选择 Worker 或新建位置",0,items);
        if(!await Confirm("找到 "+matches.Count+" 个部署",Form(choice,Info(Flag(list,"partial")?"部分账户核对失败，请先确认权限。":"新部署需继续完成微信扫码。")),"继续"))return false;
        if(choice.SelectedIndex>=matches.Count){
            account=Str(accounts[choice.SelectedIndex-matches.Count],"id");
            Notice.Text="已选择账户，请继续微信配置。";return true;
        }
        var match=matches[choice.SelectedIndex];var target=Str(match,"target");
        if(!await Confirm("确认接管 "+target,"核对账户 "+Str(match,"account")+" 后保存本机管理记录。保留原绑定、密钥和模型配置。","核对并接管"))return false;
        await Control("cloudLink",Obj(new{ticket=Str(match,"ticket"),confirm=target}));
        await ClearTarget();await Inspect();Notice.Text="已接管 "+target+"。进入日常管理时请按提示确认设备。";
        return false;
    }
    private async void CloudClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        if(Existing&&!Flag(state,"cloud")){await CreateBot();if(Existing)return;}
        if(!cloudMode){draft=new();account=null;}
        cloudMode=true;DisplayInstall();await ChooseCloud();
    });
    private async Task ShowPair(JsonObject result){
        var code=Str(result,"pair");
        if(code==""&&!Flag(state,"cloud")&&!Flag(result,"paired")){
            if(!await Confirm("配对码已过期","重新生成后旧码失效。","生成新码"))return;
            code=Str(await Control("rotate"),"pair");
        }
        if(code=="")return;
        await Confirm("完成 QQ 私聊配对",Form(Info("请在自己的 QQ 私聊中发送，30 分钟内有效。请勿向他人透露配对码。"),CommandLine("/pair "+code),Info("配对后可用 /status 检查连接。")),"我已发送");
    }
    private static async Task<Image> QR(string image){
        if(!image.StartsWith("data:image/png;base64,",StringComparison.Ordinal))throw new OperationError("scanFailed");
        using var stream=new InMemoryRandomAccessStream();
        using(var writer=new DataWriter(stream)){writer.WriteBytes(Convert.FromBase64String(image.Split(',')[1]));await writer.StoreAsync();writer.DetachStream();}
        stream.Seek(0);var bitmap=new BitmapImage();await bitmap.SetSourceAsync(stream);
        return new Image{Width=248,Height=248,Source=bitmap};
    }
    private async Task<JsonObject> Scan(JsonObject item,bool wx){
        var id=Str(item,wx?"job":"id");
        var status=Info(wx?"用本人微信扫码并在手机确认。":"用手机 QQ 扫码，选择自己的机器人。");
        var pin=Secret("如手机提示输入验证码，请在这里输入");pin.Visibility=Visibility.Collapsed;
        var panel=Form(status,pin);var dialog=Dialog(wx?"微信扫码":"QQ 授权",panel);
        var task=ShowPrivate(dialog);string img="";
        try{
            while(!task.IsCompleted){
                if(!wx&&Flag(item,"ready"))return Obj(new{scanId=id});
                if(wx&&item["stage"]==null&&item["job"]==null)return item;
                if(Str(item,"image") is {Length:>0} src&&src!=img){
                    if(img!="")panel.Children.RemoveAt(0);
                    panel.Children.Insert(0,await QR(src));img=src;
                }
                if(Str(item,"stage")=="scanned")status.Text="已扫码，等待手机确认。";
                string? code=null;
                if(Str(item,"stage")=="pin"){
                    pin.Visibility=Visibility.Visible;
                    var submit=new Button{Content="提交验证码"};
                    submit.Click+=(_,_)=>{if(pin.Password.Trim()!="")code=pin.Password.Trim();};
                    panel.Children.Add(submit);
                    while(!task.IsCompleted&&code==null)await Task.Delay(150);
                    panel.Children.Remove(submit);pin.Password="";pin.Visibility=Visibility.Collapsed;
                }
                await Task.Delay(850);
                if(task.IsCompleted)break;
                item=wx?await Control("poll",Obj(new{job=id,pin=code})):await Control("qqScanPoll",Obj(new{scanId=id}));
                if(wx&&item["stage"]==null)return item;
            }
            throw new OperationCanceledException();
        }finally{dialog.Hide();await task;}
    }
    private async Task<bool> FirstSetup(){
        if(Existing)return true;
        if(draft["credentials"]==null&&!await Configure())return false;
        if(cloudMode&&Str(draft["credentials"],"kind")=="chatgpt")throw new OperationError("planCloud");
        return ReferenceEquals(reviewed,draft)||await Diagnostics(true);
    }
    private async Task<bool> JoinChannel(){
        if(!Existing)return true;
        return await Confirm("接入同一个机器人","请只绑定本人的账号。微信与 QQ 共享资料、上下文和已开启的记忆，相关聊天片段可发送给同一模型。存档另行开启。","同意并继续");
    }
    private async Task Success(string message){
        draft=new();await Inspect();
        Notice.Text=message;
        await Confirm("连接结果",Form(Info(message),Info("等机器人上线后在私聊中发送"),CommandLine("/status"),Info("需要帮助时发 /help。通过「进入日常管理」查看聊天和设置。")),"完成");
    }
    private async void WeChatClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        if(Flag(state,"cloud")){await ChooseCloud();return;}
        if(cloudMode&&account==null&&!await ChooseCloud())return;
        bool refresh=Flag(state,"wx");
        if(refresh?!await Confirm("重新授权微信","请使用原微信账号扫码，账号不一致将停止更换。"):!await JoinChannel()||!await FirstSetup())return;
        var data=Existing?new JsonObject():draft.DeepClone().AsObject();
        data["join"]=true;data["account"]=account;
        var job=await Control(refresh?"refreshWX":cloudMode?"cloudQR":"wx",data);
        try{
            var result=await Scan(job,true);var target=Str(result,"target");
            if(target!=""){
                if(!await Confirm("在 Cloudflare 部署 "+target,"账户 "+Str(result,"account")+"。会上传选定模型凭据及微信绑定并启动 Worker。可能产生费用。","确认部署"))return;
                await Control("cloudDeploy",Obj(new{confirm=target}));
            }
            await Success(target!=""?"已部署 "+target+"。请等待约一分钟，再在运行设置中配置私人管理入口。":"微信已绑定。");
        }finally{await Control("cancel",Obj(new{job=Str(job,"job")}));}
    });
    private async void QqClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        var target="";
        if(cloudMode){
            if(!Flag(state,"cloud")){Notice.Text="Cloudflare 请先完成微信绑定与部署。本机和自建服务器可单独接入 QQ。";return;}
            await EnsureCloud();var report=await Control("cloudInspect");
            if(Flag(report,"qq")||Flag(report,"linked")){Notice.Text=Flag(report,"qq")?"此部署已接入 QQ。":"受保护的部署不允许更换绑定。";return;}
            target=Str(report,"target");
        }
        var refresh=Flag(state,"qq");
        if(refresh&&!Flag(state,"paired")){await ShowPair(state);await Inspect();return;}
        if(!refresh&&(!await JoinChannel()||!await FirstSetup()))return;
        var data=Existing?new JsonObject():draft.DeepClone().AsObject();
        data["join"]=true;data["confirm"]=target;
        var style=Choices("授权方式",0,"安装扫码组件并授权","使用 AppID 和 AppSecret");
        if(!refresh&&!await Confirm("接入 QQ "+target,Form(style,Info("选择扫码会安装项目指定的 npm 组件。请先在 QQ 开放平台创建机器人。")),"继续"))return;
        var scan=!refresh&&style.SelectedIndex==0;
        try{
            if(scan){
                var result=await Scan(await Control("qqScan",Obj(new{consent=true})),false);
                data["scanId"]=Str(result,"scanId");
            }else{
                var appId=Field("AppID");var secret=Secret("AppSecret");
                if(!await Confirm(refresh?"刷新原 QQ 凭据":"QQ 开放平台",Form(appId,secret),"继续"))return;
                data["appId"]=appId.Text.Trim();data["secret"]=secret.Password.Trim();secret.Password="";
            }
            if(!await Confirm("确认连接 "+target,"将核对 QQ 网关并保存到选择的运行位置。","连接"))return;
            var response=await Control(refresh?"refreshQQ":cloudMode?"cloudQQ":"qq",data);
            if(response["pair"]!=null)await ShowPair(response);
            await Success("QQ 已连接。首次接入请确认已完成私聊配对。");
        }finally{if(scan)await Control("qqScanCancel");}
    });
    private async void RuntimeClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        if(!Existing){Notice.Text="请先绑定机器人。";return;}
        var live=state["settings"];
        var target="";
        if(cloudMode){
            await EnsureCloud();
            var check=await Control("cloudInspect");
            if(Flag(check,"linked")){await UpgradeCloud();return;}
            live=check["settings"];target=Str(check,"target");
        }
        if(live==null){Notice.Text="请先启动已保存的机器人。";return;}
        var change=Check("更换主模型凭据，重新核对媒体授权");
        var companion=Check("允许主动陪伴",Flag(live,"companion"));
        var think=Check("允许结合近期聊天主动思考，可能计费",Flag(live,"think"));
        var speaking=Check("开启英语成长",Flag(live,"speaking"));
        var form=Form(companion,think,speaking,change);
        var origin=Field("私人管理入口 · HTTPS 域名",Str(live,"profileOrigin"));
        var bind=Check("将域名绑定到当前 Worker",Flag(live,"customDomain"));
        var consent=Check("确认有权使用该域名并允许更改访问入口");
        if(cloudMode){form.Children.Add(origin);form.Children.Add(bind);form.Children.Add(consent);}
        if(!await Confirm("运行设置 "+target,form,"继续"))return;
        draft=new();state["settings"]=live.DeepClone();
        if(!await Configure(change.IsChecked!=true))return;
        var extras=draft["extras"]!.AsObject();
        extras["companion"]=companion.IsChecked==true;extras["think"]=companion.IsChecked==true&&think.IsChecked==true;
        extras["speaking"]=speaking.IsChecked==true;
        if(cloudMode){
            var address=origin.Text.Trim().TrimEnd('/').ToLowerInvariant();
            extras["profileOrigin"]=address;extras["shared"]=address!="";
            draft["bindDomain"]=bind.IsChecked==true&&(address!=Str(live,"profileOrigin")||!Flag(live,"customDomain"));
            draft["domainConsent"]=consent.IsChecked==true;
            draft["confirm"]=target;
        }
        if(!await Confirm("应用到 "+BotName,"将重新连接当前实例。更换主服务商后，媒体功能可能需要重新启用。","保存并应用"))return;
        await Control(cloudMode?"cloudUpdate":"update",draft);draft=new();await Inspect();Notice.Text="运行设置已更新。";
    });
    private async void ServerClick(object sender,RoutedEventArgs e)=>await SetupTask(async()=>{
        if(sshMode){
            if(!await Confirm("断开自建服务器","只关闭管理连接，服务器程序继续运行。","断开"))return;
            await Admin("ssh",new{op="disconnect"});await ClearTarget();await Inspect();return;
        }
        var host=Field("SSH 地址");var user=Field("用户名");var port=Field("SSH 端口","22",5);
        var export=new Button{Content="保存服务器源码包"};
        export.Click+=async(_,_)=>{
            try{
                var picker=new FileSavePicker{SuggestedFileName="Alex-"+HostClient.Edition+"-Server"};
                picker.FileTypeChoices.Add("ZIP",new[]{".zip"});InitPicker(picker);
                var file=await picker.PickSaveFileAsync();if(file==null)return;
                using var input=File.OpenRead(Path.Combine(AppContext.BaseDirectory,"server.zip"));
                using var tx=await file.OpenTransactedWriteAsync();using var output=tx.Stream.AsStreamForWrite();
                output.SetLength(0);await input.CopyToAsync(output);await output.FlushAsync();await tx.CommitAsync();
                export.Content="已保存，可上传至服务器";
            }catch{export.Content="保存失败，重试";}
        };
        var manual=Check("我已手动通过 SSH 转发 127.0.0.1:47821");
        if(!await Confirm("连接自建服务器",Form(export,Info("首次使用请将源码包解压至服务器，在已安装 Node.js 24 的交互终端进入项目目录执行"),CommandLine("npm ci --omit=dev\nnpm run server"),Info("已有常驻配置可在原目录恢复"),CommandLine("npm run resume"),Info("保持终端开启。程序将建立 SSH 隧道，无须开放管理端口。"),host,user,port,manual),"连接"))return;
        var connected=false;
        try{
            JsonObject result;
            if(manual.IsChecked==true)result=await Admin("ssh",new{op="manual"});
            else{
                if(!int.TryParse(port.Text,out var number))throw new OperationError("sshInput");
                var tunnel=await Admin("ssh",new{op="start",channel="manage",host=host.Text.Trim(),user=user.Text.Trim(),port=number});
                Notice.Text="请在系统 SSH 窗口确认服务器身份并登录。";
                do{await Task.Delay(850);result=await Admin("ssh",new{op="check",id=Str(tunnel,"id")});}while(Flag(result,"pending"));
            }
            var id=Str(result,"id");
            if(!await Confirm("验证服务器",Form(Info("只在远端 Alex 的交互终端输入此码。确认服务器可信后再继续。"),CommandLine(Str(result,"code"))),"已输入"))return;
            for(int i=0;i<20;i++){
                var response=await Admin("ssh",new{op="pair",id});
                if(Flag(response,"connected")){connected=true;break;}
                await Task.Delay(800);
            }
            if(!connected)throw new OperationError("linkExpired");
            await ClearTarget();await Inspect();Notice.Text="已连接服务器。可在这里继续绑定或管理。";
        }finally{if(!connected)await Admin("ssh",new{op="disconnect"});}
    });
}
