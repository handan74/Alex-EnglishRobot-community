using System;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private ContentDialog? privateDialog;
    private async Task<ContentDialogResult> ShowPrivate(ContentDialog dialog)
    {
        if(privateDialog!=null||!model.Connected&&Setup.Visibility!=Visibility.Visible)return ContentDialogResult.None;
        privateDialog=dialog;RenderProgress();
        try{return await dialog.ShowAsync();}
        finally{privateDialog=null;RenderProgress();}
    }

    private async Task ManageAsync(Func<Task> action)
    {
        if(!ready||!model.Connected)return;
        ready=false;managing=true;RenderProgress();
        searchDelay.Stop();
        Nav.IsEnabled=Refresh.IsEnabled=Session.IsEnabled=BotSwitcher.IsEnabled=Filters.IsHitTestVisible=AddNote.IsEnabled=Paging.IsHitTestVisible=Tools.IsHitTestVisible=false;
        try{await action();}
        catch(OperationCanceledException){Status.Text="已取消。";}
        catch(OperationError e) when(e.Message=="locked"){await model.ResetAsync("会话已失效，请重新登录。");}
        catch(System.IO.IOException){Status.Text="未能完成文件操作或连接已断开，请检查后重试。";}
        catch(OperationError e) when(e.Message!="locked"){
            Status.Text=e.Message switch{
                "invalid"=>"内容未通过检查，或记忆尚未开启。请刷新核对。",
                "damaged"=>"密码错误或备份不完整，未写入任何数据。",
                "owner"=>"备份与当前账号或共享范围不一致，未写入任何数据。",
                "oversize"=>"文件或内容过大，请缩小范围后重试。",
                "disabled"=>"服务未开启或当前模型不支持该功能。",
                "forbidden"=>"当前部署未启用此功能，或验证码无效。",
                "conflict"=>"数据已更新或确认已过期，请刷新后重新操作。",
                _=>"未能确认操作结果，请刷新后核对。"
            };
        }
        catch(Exception){Status.Text="操作没有完成，请先刷新并核对。";}
        finally{
            ready=true;managing=false;RenderProgress();
            Nav.IsEnabled=Refresh.IsEnabled=Session.IsEnabled=BotSwitcher.IsEnabled=Filters.IsHitTestVisible=AddNote.IsEnabled=Paging.IsHitTestVisible=Tools.IsHitTestVisible=true;
            if(closePending)Close();
        }
    }
    private async void EditNote(object sender,RoutedEventArgs e)
    {
        if(Nav.SelectedIndex!=2)return;
        var row=((Button)sender).DataContext as Detail;
        await ManageAsync(async()=>{
            var input=new TextBox{Header="最多 80 个字符，请勿填写密码等敏感信息。",MaxLength=80,Text=row?.Text??"",TextWrapping=TextWrapping.Wrap};
            var dialog=Dialog(row==null?"新增固定记忆":"编辑固定记忆",input,"保存");
            dialog.IsPrimaryButtonEnabled=false;
            input.TextChanged+=(_,_)=>dialog.IsPrimaryButtonEnabled=input.Text.Trim().Length>0&&input.Text.Trim()!=row?.Text;
            if(await ShowPrivate(dialog)!=ContentDialogResult.Primary)return;
            await model.ManageAsync("note",new{id=row?.Id??0,old=row?.Text,text=input.Text.Trim()});
        });
    }
    private async void DeleteItem(object sender,RoutedEventArgs e)
    {
        if(Nav.SelectedIndex is not (1 or 2)||((Button)sender).DataContext is not Detail row)return;
        var target=Nav.SelectedIndex==1?"message":"note";
        await ManageAsync(async()=>{
            var linked=true;
            while(model.Connected){
                var preview=await model.ManageAsync("preview",new{target,id=row.Id,linked});
                string scope=linked?"包含直接关联的内容":"仅删除选中项";
                var content=$"{row.Text}\n\n{scope}。将删除 {preview.Archive} 条存档、{preview.Recent} 条近期消息、{preview.Notes} 条记忆、{preview.Speech} 条口语记录。\n\n无法撤销。平台客户端中的消息不受影响。";
                var dialog=Dialog("确认删除范围",new ScrollViewer{MaxHeight=285,Content=new TextBlock{Text=content,TextWrapping=TextWrapping.Wrap}},"确认删除");
                dialog.SecondaryButtonText=linked?"仅选中项":"包含关联内容";
                var result=await ShowPrivate(dialog);
                if(result==ContentDialogResult.Secondary){linked=!linked;continue;}
                if(result==ContentDialogResult.Primary)
                    await model.ManageAsync("remove",new{revision=preview.Revision});
                break;
            }
        });
    }
}
