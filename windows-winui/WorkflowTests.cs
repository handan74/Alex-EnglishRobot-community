using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Windows.Storage;

namespace Alex.Native;

public sealed partial class Shell
{
    private async Task VerifyWelcome(){
        var hint=GuideContent(false,false,"",false,false);
        Require(HasText(hint,"第一次配置")&&HasText(hint,"/setting"),"first installation instructions");
        Require(HasText(GuideContent(true,false,"Sky",true,false),"这台电脑已找到机器人"),"saved robot instructions");
        var bots=Obj(new{bots=new object[]{new{id="main",label="Sky",saved=true},
            new{id="second",cloud="cloud-example",label="Mountain"},new{id="unused",saved=false},new{id="parked",parked=true,saved=true}}});
        var items=BotChoices(bots["bots"]!.AsArray(),"main",_=>{});
        Require(items.Children.Count==2&&!((Button)items.Children[0]).IsEnabled&&((Button)items.Children[1]).IsEnabled,"known robot choices");
        var task=Guide(true);
        await Task.Delay(300);
        Require(privateDialog?.SecondaryButtonText=="切换机器人","returning user guide");
        await Capture("returning",(ScrollViewer)privateDialog!.Content);
        privateDialog.Hide();await task;
    }

    private async Task VerifyBackup(){
        Require(App.Testing&&!model.Remote,"fixture only");
        var password=Guid.NewGuid().ToString("N");
        var box=BackupAsync();
        await Task.Delay(200);
        Require(privateDialog!=null&&!privateDialog.IsPrimaryButtonEnabled,"password required");
        var panel=(StackPanel)((ScrollViewer)privateDialog!.Content).Content;
        var inputs=panel.Children.OfType<PasswordBox>().ToArray();
        inputs[0].Password=inputs[1].Password="12345";
        await Idle();
        Require(!privateDialog.IsPrimaryButtonEnabled,"five-character passwords");
        inputs[0].Password=inputs[1].Password="123456";
        await Idle();
        Require(privateDialog.IsPrimaryButtonEnabled,"six-character passwords");
        inputs[0].Password=password;
        await Idle();
        Require(!privateDialog.IsPrimaryButtonEnabled,"mismatched passwords");
        inputs[1].Password=password;
        await Idle();
        Require(privateDialog.IsPrimaryButtonEnabled,"matching passwords");
        inputs[0].Password=inputs[1].Password="";
        privateDialog.Hide();await box;
        Require(ValidCode("AX-ABCD-EFGH-JKLM")&&!ValidCode("AX-ABCD"),"verification format");

        // Use the production desktop transport and Windows storage transaction.
        // Only dialog interaction with the OS picker is replaced by a new temp file.
        var dir=await StorageFolder.GetFolderFromPathAsync(Path.GetTempPath());
        var file=await dir.CreateFileAsync("Alex-check-"+Guid.NewGuid().ToString("N")+".alexbackup",CreationCollisionOption.FailIfExists);
        try{
            var download=await PrepareDownload(await VerifiedAsync("backupStart",new{password,attachments=true}));
            Require(Str(download,"name")=="Alex.alexbackup"&&Num(download,"size")>32,"encrypted download");
            await WriteDownload(file,Num(download,"size"));
            await Upload(file,512UL*1024*1024);
            var match=await InvokeAsync("restoreInspect",new{password});
            Require(Num(match["target"]?["counts"],"chats")==63,"disk backup round trip");
        }finally{
            await CancelTransfer();await file.DeleteAsync(StorageDeleteOption.PermanentDelete);
        }
    }
}
