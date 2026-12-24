using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.Storage.Pickers;
using Windows.Storage;
using System.IO;

namespace Alex.Native;

public sealed partial class Shell
{
    private static JsonObject Obj(object data)=>JsonSerializer.SerializeToNode(data)!.AsObject();
    private static string Str(JsonNode? n,string key,string fallback="")=>n?[key]?.ToString()??fallback;
    private static int Num(JsonNode? n,string key)=>n?[key]?.GetValue<int>()??0;
    private static bool Flag(JsonNode? n,string key)=>n?[key]?.GetValue<bool>()==true;
    private static TextBlock Info(string value)=>new(){Text=value,TextWrapping=TextWrapping.Wrap,FontSize=14};
    private static StackPanel Form(params UIElement[] items){
        var panel=new StackPanel{Spacing=10};
        foreach(var item in items)panel.Children.Add(item);
        return panel;
    }
    private static CheckBox Check(string title,bool value=false)=>new(){Content=title,IsChecked=value};
    private static ComboBox Choices(string title,int index,params string[] values){
        var box=new ComboBox{Header=title,HorizontalAlignment=HorizontalAlignment.Stretch};
        foreach(var option in values)box.Items.Add(option);
        box.SelectedIndex=index;
        return box;
    }
    private async Task<bool> Confirm(string title,object content,string action="确定"){
        var body=content is UIElement element?element:Info(content.ToString()!);
        var scroll=new ScrollViewer{Content=body,MaxHeight=Math.Max(170,Root.ActualHeight-220),Padding=new Thickness(0,0,12,0)};
        try{return await ShowPrivate(Dialog(title,scroll,action))==ContentDialogResult.Primary;}
        finally{scroll.Content=null;}
    }
    private async Task<JsonObject> InvokeAsync(string name,object? args=null){
        var client=model.Client;
        var reply=await client.ReadAsync("action",new{name,data=args??new{}});
        if(!model.Connected||model.Client!=client)throw new OperationError("locked");
        return JsonNode.Parse(reply.Payload.GetRawText())!.AsObject();
    }
    private async Task<JsonObject> VerifiedAsync(string name,object? args=null){
        var data=Obj(args??new{});
        try{return await InvokeAsync(name,data);}
        catch(OperationError e) when(e.Message=="verify"){
            if(!model.Remote){
                var example=await model.Client.ReadAsync("exampleVerify");
                data["code"]=example.Payload.GetProperty("code").GetString();
            }else{
                for(int attempt=0;attempt<5;attempt++){
                    var entry=new PasswordBox{Header="一次性验证码",PlaceholderText="AX-XXXX-XXXX-XXXX",MaxLength=32};
                    var body=Form(Info("请在已绑定的微信或 QQ 私聊中发送以下指令。核对操作后，在 5 分钟内粘贴验证码。"),CommandLine("/verify"),entry);
                    if(attempt>0)body.Children.Add(Info("验证码未通过，请检查最新收到的验证码。"));
                    var request=Dialog("二次验证",body,name=="backupStart"?"验证并加密":"确认执行");
                    request.IsPrimaryButtonEnabled=false;
                    entry.PasswordChanged+=(_,_)=>request.IsPrimaryButtonEnabled=ValidCode(entry.Password);
                    if(await ShowPrivate(request)!=ContentDialogResult.Primary)throw new OperationCanceledException();
                    data["code"]=entry.Password.Trim().ToUpperInvariant();entry.Password="";
                    try{return await InvokeAsync(name,data);}
                    catch(OperationError rejected) when(rejected.Message=="forbidden"&&attempt<4){}
                    finally{data.Remove("code");}
                }
                throw new OperationError("forbidden");
            }
            return await InvokeAsync(name,data);
        }
    }
    private async Task RefreshData(string message){
        model.Invalidate();
        await model.SelectAsync(Nav.SelectedIndex,true);
        if(model.Data!=null)Status.Text=message;
    }
    private int toolsPage=-1;
    private Snapshot? toolsData;
    private void RenderTools(int index,Snapshot? data){
        var active=data!=null&&index is 4 or 5;
        ToolStrip.Visibility=ShowIf(active);
        if(!active){if(!model.Connected){toolsData=null;Tools.Children.Clear();}return;}
        if(toolsPage==index&&toolsData==data)return;
        toolsPage=index;toolsData=data;
        Tools.Children.Clear();
        void Add(string title,Func<Task> run){
            var button=new Button{Content=title,CornerRadius=new CornerRadius(8)};
            button.Click+=async (_,_)=>await ManageAsync(run);
            Tools.Children.Add(button);
        }
        if(index==4){
            Add("问候与媒体",ChannelOptions);
            if(data!.Payload.TryGetProperty("companion",out var c)&&c.ValueKind==JsonValueKind.True)Add("主动陪伴",CompanionOptions);
            Add("生词本",()=>Book(false));
            if(data.Payload.TryGetProperty("speaking",out var s)&&s.ValueKind==JsonValueKind.True)Add("英语成长",()=>Book(true));
            Add("隐私管理",PrivacyOptions);
        }else{
            Add("下载加密备份",BackupAsync);
            Add("从文件恢复",RestoreAsync);
            Add("管理空间",ManageSpaces);
            Add("导出聊天记录",ExportAsync);
        }
    }
    private async void OpenOptions(object sender,RoutedEventArgs e){
        await ManageAsync(async()=>{
            if(Nav.SelectedIndex==3){
                if(!await Confirm("清空手填资料？","手填资料将被移除。原有双端共享和存档可见范围可能发生变化。此操作无法撤销。","继续验证"))return;
                var result=await VerifiedAsync("clearProfile",new{revision});
                dirty=false;
                if(Flag(result,"revoked"))await model.ResetAsync("资料已清空，请重新登录。");
                else await RefreshData("手填资料已清空。");
            }else{
                var dialog=Dialog("聊天记录管理","导出可选择平台、日期、格式和附件。批量删除需要先预览并验证。","导出记录");
                dialog.SecondaryButtonText="按日期删除";
                var r=await ShowPrivate(dialog);
                if(r==ContentDialogResult.Primary)await ExportAsync();
                if(r==ContentDialogResult.Secondary)await RemoveRange("range");
            }
        });
    }
    private async Task PrivacyOptions(){
        var action=Choices("操作范围",0,"仅清空近期上下文","按日期删除聊天","暂停长期记忆并清空近期对话","清空聊天、记忆和口语记录");
        if(!await Confirm("隐私管理",Form(Info("手填资料、生词和平台客户端记录保留。继续之前请先备份。"),action),"继续"))return;
        if(action.SelectedIndex==2){
            if(!await Confirm("暂停记忆？","清空近期对话，暂停长期学习。已有存档和长期记忆保留。","继续验证"))return;
            await VerifiedAsync("pauseMemory");
            await RefreshData("长期记忆已暂停。");return;
        }
        await RemoveRange(action.SelectedIndex switch{0=>"recent",1=>"range",_=>"all"});
    }
    private async Task<JsonObject?> RangeAsync(bool export){
        var source=Choices("平台",model.History.Platform switch{"WeChat"=>1,"QQ"=>2,_=>0},"全部平台","微信","QQ");
        var start=new CalendarDatePicker{Header="开始日期",PlaceholderText="最早",HorizontalAlignment=HorizontalAlignment.Stretch};
        var end=new CalendarDatePicker{Header="结束日期",PlaceholderText="最新",HorizontalAlignment=HorizontalAlignment.Stretch};
        if(DateTimeOffset.TryParse(model.History.Day,out var chosen))start.Date=end.Date=chosen;
        var format=Choices("文件格式",0,"Markdown","JSON");
        var media=Check("包含已存附件");
        var form=Form(source,start,end);
        if(export){form.Children.Add(format);form.Children.Add(media);form.Children.Add(Info("日期留空会导出全部记录。文件未加密，请妥善保管。"));}
        if(!await Confirm(export?"导出聊天记录":"选择要删除的日期",form,export?"继续验证":"预览"))return null;
        if(!export&&(!start.Date.HasValue||!end.Date.HasValue)||start.Date>end.Date)throw new OperationError("invalid");
        string DayValue(CalendarDatePicker box)=>box.Date?.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture)??"";
        var data=Obj(new{start=DayValue(start),end=DayValue(end),platform=source.SelectedIndex switch{1=>"WeChat",2=>"QQ",_=>""}});
        if(export){data["format"]=format.SelectedIndex==0?"md":"json";data["attachments"]=media.IsChecked==true;}
        return data;
    }
    private async Task RemoveRange(string target){
        var range=target=="range"?await RangeAsync(false):new JsonObject();
        if(range==null)return;
        range["target"]=target;
        var p=await InvokeAsync("rangePreview",range);
        string scope=target=="recent"?"仅近期上下文":target=="all"?"全部记录":$"{Str(range,"start")} 至 {Str(range,"end")}  {Str(range,"platform")}";
        var body=Form(Info(scope),Info($"将删除 {p["archived"]} 条存档、{p["recent"]} 条近期消息、{p["notes"]} 条记忆及 {p["speaking"]} 条口语记录。此操作无法撤销。"));
        foreach(var item in p["examples"]!.AsArray())body.Children.Add(Info(Str(item,"text")));
        if(!await Confirm("删除预览",body,"确认并验证"))return;
        await VerifiedAsync("rangeRemove",new{id=Str(p,"id")});
        model.Memory=new();model.History=new();priorFilter=null;
        updating=true;Channel.SelectedIndex=0;Day.Date=null;Search.Text="";updating=false;
        await RefreshData("已删除所选范围。");
    }
    private void InitPicker(object picker)=>WinRT.Interop.InitializeWithWindow.Initialize(picker,WinRT.Interop.WindowNative.GetWindowHandle(this));
    private async Task<StorageFile?> PickFile(params string[] types){
        var picker=new FileOpenPicker();
        foreach(var type in types)picker.FileTypeFilter.Add(type);
        InitPicker(picker);
        return await picker.PickSingleFileAsync();
    }
    private async Task Upload(StorageFile file,ulong max){
        var size=(await file.GetBasicPropertiesAsync()).Size;
        if(size>max||size==0)throw new OperationError("oversize");
        await InvokeAsync("uploadStart",new{size});
        using var stream=await file.OpenStreamForReadAsync();
        byte[] bytes=new byte[20000];int offset=0,n;
        while((n=await stream.ReadAsync(bytes))>0){
            await InvokeAsync("uploadPart",new{offset,data=Convert.ToBase64String(bytes,0,n)});
            offset+=n;Status.Text=$"正在本机读取  {100L*offset/(long)size}%";
        }
    }
    private static bool ValidCode(string value)=>System.Text.RegularExpressions.Regex.IsMatch(
        value.Trim().ToUpperInvariant(),@"\AAX(-[A-HJ-NP-Z2-9]{4}){3}\z");
    private async Task<JsonObject> PrepareDownload(JsonObject result){
        while(Flag(result,"more")){
            Status.Text=$"正在准备第 {result["step"]} 批记录…";
            result=await InvokeAsync("next");
        }
        return result;
    }
    private async Task ReceiveFile(JsonObject result){
        result=await PrepareDownload(result);
        var name=Str(result,"name");
        if(name is not ("Alex.alexbackup" or "Alex-chat.json" or "Alex-chat.md"))throw new OperationError("invalid");
        var total=Num(result,"size");
        StorageFile? file=null;
        while(file==null){
            Status.Text="文件已准备好，请选择保存位置。";
            try{
                var picker=new FileSavePicker{SuggestedFileName=Path.GetFileNameWithoutExtension(name)+"-"+DateTime.Now.ToString("yyyyMMdd-HHmmss"),
                    SuggestedStartLocation=PickerLocationId.Downloads};
                picker.FileTypeChoices.Add("Alex",new List<string>{Path.GetExtension(name)});
                InitPicker(picker);
                file=await picker.PickSaveFileAsync();
            }catch(Exception ex) when(ex is not OperationCanceledException){
                if(!await Confirm("无法打开保存窗口","可将文件保存到 Windows 下载文件夹，原有文件不会被覆盖。","保存到下载文件夹"))throw new OperationCanceledException();
                var path=await WindowsDownloads();
                file=await path.CreateFileAsync("Alex-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+Path.GetExtension(name),CreationCollisionOption.GenerateUniqueName);
                break;
            }
            if(file==null&&!await Confirm("还没有保存文件","已取消选择保存位置。可以重新选择，无需再次验证。","重新选择"))throw new OperationCanceledException();
        }
        await WriteDownload(file,total);
        Status.Text="已保存 "+file.Name;
        var location=Info(file.Path==""?file.Name:file.Path);location.IsTextSelectionEnabled=true;
        var dialog=Dialog(name.EndsWith(".alexbackup")?"加密备份已保存":"聊天记录已导出",Form(location,Info($"{total:N0} 字节 · 已核对文件大小")),"打开所在文件夹");
        dialog.CloseButtonText="完成";
        if(await ShowPrivate(dialog)==ContentDialogResult.Primary){
            try{
                var parent=await file.GetParentAsync();
                if(parent!=null&&await Windows.System.Launcher.LaunchFolderAsync(parent))return;
            }catch(Exception){/* The file has already been committed and checked. */}
            Status.Text="已保存，无法打开文件夹。"+file.Path;
        }
    }
    private async Task WriteDownload(StorageFile file,int total){
        using(var tx=await file.OpenTransactedWriteAsync()){
            using var output=tx.Stream.AsStreamForWrite();
            output.SetLength(0);
            for(int offset=0;offset<total;){
                var part=await InvokeAsync("downloadPart",new{offset});
                var block=Convert.FromBase64String(Str(part,"data"));
                if(block.Length==0||offset+block.Length>total||offset+block.Length!=Num(part,"offset"))throw new IOException();
                await output.WriteAsync(block);
                offset+=block.Length;
                Status.Text=$"正在保存  {100L*offset/total}%";
            }
            await output.FlushAsync();
            await tx.CommitAsync();
        }
        if((await file.GetBasicPropertiesAsync()).Size!=(ulong)total)throw new IOException();
    }
    [System.Runtime.InteropServices.DllImport("shell32.dll")]
    private static extern int SHGetKnownFolderPath(in Guid folder,uint flags,IntPtr token,out IntPtr path);
    private static async Task<StorageFolder> WindowsDownloads(){
        var id=new Guid("374DE290-123F-4565-9164-39C4925E467B");
        var result=SHGetKnownFolderPath(in id,0,IntPtr.Zero,out var ptr);
        try{
            System.Runtime.InteropServices.Marshal.ThrowExceptionForHR(result);
            return await StorageFolder.GetFolderFromPathAsync(System.Runtime.InteropServices.Marshal.PtrToStringUni(ptr)!);
        }finally{System.Runtime.InteropServices.Marshal.FreeCoTaskMem(ptr);}
    }
    private async Task CancelTransfer(){
        if(model.Connected)try{await InvokeAsync("cancel");}catch{}
    }
    private async Task ExportAsync(){
        var range=await RangeAsync(true);
        if(range==null)return;
        try{await ReceiveFile(await VerifiedAsync("exportStart",range));}
        finally{await CancelTransfer();}
    }
    private async Task BackupAsync(){
        var a=new PasswordBox{Header="设置密码，至少 6 个字符",MaxLength=256};
        var b=new PasswordBox{Header="再次输入密码",MaxLength=256};
        var files=Check("包含已存图片和音频");
        var hint=Info("设置密码后，在微信或 QQ 验证，再选择保存位置。");
        var body=Form(Info("包含资料、记忆、聊天、生词、口语和设置。密码只在本机使用，丢失后无法恢复。备份期间请暂停聊天。"),files,a,b,hint);
        var request=Dialog("下载加密备份",new ScrollViewer{Content=body,MaxHeight=Math.Max(170,Root.ActualHeight-220)},"继续验证");
        request.IsPrimaryButtonEnabled=false;
        void Validate(){
            var message=PasswordIssue(a.Password,b.Password);
            request.IsPrimaryButtonEnabled=message=="";
            hint.Text=message==""?"密码一致。下一步将在绑定私聊中验证身份。":message;
        }
        a.PasswordChanged+=(_,_)=>Validate();b.PasswordChanged+=(_,_)=>Validate();
        if(await ShowPrivate(request)!=ContentDialogResult.Primary||!request.IsPrimaryButtonEnabled)return;
        var data=new{password=a.Password,attachments=files.IsChecked==true};
        a.Password=b.Password="";
        try{
            Status.Text="正在申请备份验证…";
            var result=await VerifiedAsync("backupStart",data);
            await ReceiveFile(result);
        }
        catch(OperationCanceledException){Status.Text="已取消备份，未保存新备份。";}
        catch(OperationError ex) when(ex.Message=="locked"){throw;}
        catch(Exception ex){
            var detail=ex switch{
                OperationError {Message:"forbidden"}=>"验证码未通过，请重新发起备份并使用最新的验证码。",
                OperationError {Message:"conflict"}=>"验证码已过期或数据在备份期间发生了变化。请暂停聊天后重新备份。",
                OperationError {Message:"oversize"}=>"备份超过大小限制，请取消勾选附件后重试。",
                OperationError=>"无法完成备份。请检查连接和机器人版本后重试。",
                _=>"文件未能确认写入。请检查保存位置、可用磁盘空间和写入权限。"
            };
            Status.Text=detail;await ShowPrivate(Dialog("未完成备份",detail));
        }
        finally{await CancelTransfer();}
    }
    private static string PasswordIssue(string a,string b)=>a.Trim().Length<6?"密码至少需要 6 个字符，首尾空格不计入长度。":
        b==""?"请再次输入密码。":a!=b?"两次密码不一致，请检查后再继续。":"";
    private static string Counts(JsonNode? info){
        var c=info?["counts"];
        return $"资料 {info?["profile"]} 项 · 存档 {c?["chats"]} 条 · 近期 {c?["recent"]} 条 · 记忆 {c?["notes"]} 条 · 生词 {c?["words"]} 个 · 口语 {c?["speech"]} 条 · 附件 {c?["files"]} 个";
    }
    private async Task RestoreAsync(){
        var file=await PickFile(".alexbackup");
        if(file==null)return;
        var pass=new PasswordBox{Header="备份密码",MaxLength=256};
        if(!await Confirm("本机校验",Form(Info(file.Name+" · 文件只在本机解密和校验。"),pass),"校验"))return;
        try{
            await Upload(file,512UL*1024*1024);
            var plan=await InvokeAsync("restoreInspect",new{password=pass.Password});
            pass.Password="";
            var body=Form(Info("当前空间"),Info(Counts(plan["current"])),Info("备份内容"),Info(Counts(plan["target"])),
                Info("确认后将解密内容传回当前机器人，只写入新的非活动空间。备份可能包含已删除的记录。自定义公开主题需要重新填写。"));
            if(!await Confirm("恢复预览",body,"新建空间并验证"))return;
            Status.Text="正在恢复到新空间…";
            await VerifiedAsync("restoreStart",new{id=Str(plan,"id")});
            await RefreshData("已恢复到新空间，尚未切换。");
        }finally{await CancelTransfer();}
    }
    private async Task ManageSpaces(){
        var spaces=await InvokeAsync("spaces");
        var list=spaces["spaces"]!.AsArray().Where(n=>Str(n,"id")!=Str(spaces,"space")).ToArray();
        if(list.Length==0){await ShowPrivate(Dialog("当前空间",Counts(spaces["current"])+"\n没有其他可切换的空间。"));return;}
        var choice=Choices("选择空间",0,list.Select(n=>Str(n,"id")=="original"?"原空间":"恢复空间 "+Str(n,"id")[..6]).ToArray());
        var hint=Info(Counts(list[0]));
        choice.SelectionChanged+=(_,_)=>hint.Text=Counts(list[choice.SelectedIndex]);
        var dialog=Dialog("管理空间",Form(Info("当前空间"),Info(Counts(spaces["current"])),choice,hint),"切换");
        dialog.SecondaryButtonText="删除副本";
        var r=await ShowPrivate(dialog);
        if(r==ContentDialogResult.None)return;
        var id=Str(list[choice.SelectedIndex],"id");
        bool remove=r==ContentDialogResult.Secondary;
        if(remove&&id=="original"){Status.Text="原空间不可删除。";return;}
        if(!await Confirm(remove?"永久删除所选副本？":"切换到所选空间？",remove?"此操作无法撤销。":"切换将结束本次登录。两个空间后续的对话不会自动合并。","继续验证"))return;
        await VerifiedAsync(remove?"dropSpace":"switchSpace",new{id});
        if(!remove)await model.ResetAsync("已切换空间，请重新登录。");
        else await RefreshData("已删除所选副本。");
    }
}
