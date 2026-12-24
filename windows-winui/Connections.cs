using System;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private ContentDialog Dialog(string title,object body,string? accept=null)=>new(){
        Title=title,Content=body,XamlRoot=Root.XamlRoot,RequestedTheme=Root.RequestedTheme,
        PrimaryButtonText=accept??"",CloseButtonText=accept==null?"知道了":"取消"
    };
    private async Task<bool> MayLeaveAsync()
    {
        if(!dirty)return true;
        return await ShowPrivate(Dialog("放弃未保存的资料？","继续操作会清除本次草稿。","放弃草稿"))==ContentDialogResult.Primary;
    }
    private async void SessionClick(object sender,RoutedEventArgs e)
    {
        if(!ready)return;
        if(!model.Remote||!model.Connected){
            await ShowSetup();
            return;
        }
        if(!await MayLeaveAsync())return;
        if(model.Managed&&!temporaryTicket&&!await Confirm("撤销此设备？","下次访问需要重新在绑定私聊确认。","退出并撤销"))return;
        await SwitchAsync(null,true);
        await ShowSetup();
    }
    private async Task LoginAsync()
    {
        var input=new PasswordBox{Header="一次性登录链接",PlaceholderText="https://…/profile#…",MaxLength=400,PasswordRevealMode=PasswordRevealMode.Hidden};
        var help=new TextBlock{Text="在已绑定的微信或 QQ 私聊中发送 /setting。复制尚未打开的完整链接，粘贴到下方。请核对自己的域名。",TextWrapping=TextWrapping.Wrap};
        var site=new TextBlock{TextWrapping=TextWrapping.Wrap};
        var body=new StackPanel{Spacing=14};
        body.Children.Add(help);body.Children.Add(CommandLine("/setting"));body.Children.Add(input);body.Children.Add(site);
        body.Children.Add(new TextBlock{Text="仅本次登录。链接用后失效。登录可能使手机网页的会话失效，退出后可重新申请。",TextWrapping=TextWrapping.Wrap});
        var dialog=Dialog("连接已部署的云端机器人",new ScrollViewer{Content=body,MaxHeight=Math.Max(160,Root.ActualHeight-210)},"确认域名并登录");
        dialog.IsPrimaryButtonEnabled=false;
        input.PasswordChanged+=(_,_)=>{
            var match=Regex.Match(input.Password.Trim(),@"\Ahttps://([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63})/profile#ALX1[a-f0-9]{48}\z");
            dialog.IsPrimaryButtonEnabled=match.Success;
            site.Text=match.Success?"即将连接  "+match.Groups[1].Value:"请粘贴完整的 HTTPS 登录链接。";
        };
        var result=await ShowPrivate(dialog);
        var value=input.Password.Trim();
        var accepted=result==ContentDialogResult.Primary&&dialog.IsPrimaryButtonEnabled;
        input.Password="";
        if(accepted)
            await SwitchAsync(value,false);
    }
    private async Task SwitchAsync(string? link,bool logoutOnly)
    {
        if(!logoutOnly&&string.IsNullOrWhiteSpace(link))return;
        switching=true;RenderProgress();
        ready=Nav.IsEnabled=Refresh.IsEnabled=BotSwitcher.IsEnabled=Session.IsEnabled=false;
        try{
            if(model.Managed&&!temporaryTicket&&!logoutOnly){
                try{await Admin("detach");}catch{await model.ResetAsync("管理连接已断开。");}
            }else if(model.Connected&&model.Remote)await model.LogoutAsync();
            if(!logoutOnly)Nav.SelectedIndex=0;
            if(!logoutOnly){
                await model.ConnectAsync(link);
                ShowDaily();
                if(model.Connected&&model.Remote)lockTimer.Start();
            }
        }finally{
            switching=false;RenderProgress();
            ready=Nav.IsEnabled=Refresh.IsEnabled=BotSwitcher.IsEnabled=Session.IsEnabled=true;
            if(closePending)Close();
        }
    }
}
