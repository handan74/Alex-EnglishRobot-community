using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Text.Json.Nodes;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private static TextBlock Subhead(string title)=>new(){Text=title,FontWeight=Microsoft.UI.Text.FontWeights.SemiBold,FontSize=17,Margin=new Thickness(0,10,0,0)};
    private static TimePicker Clock(string time)=>new(){Time=TimeSpan.Parse(time),ClockIdentifier="24HourClock",HorizontalAlignment=HorizontalAlignment.Stretch};
    private async Task ChannelOptions()
    {
        var report=await InvokeAsync("channels");
        var channels=report["channels"]!.AsObject();
        var sides=channels.Select(p=>p.Key).ToArray();
        if(sides.Length==0)throw new OperationError("disabled");
        string Label(string side)=>side=="QQ"?"QQ":"微信";
        var together=Flag(report,"single")&&sides.Length>1;
        var main=sides[0];
        if(!together&&sides.Length>1){
            var select=Choices("聊天平台",0,sides.Select(Label).ToArray());
            if(!await Confirm("选择要调整的平台",select,"继续"))return;
            main=sides[select.SelectedIndex];
        }
        var current=channels[main]!;
        var values=current["values"]!.DeepClone();
        var morning=Check("早上",Flag(values,"morning"));
        var evening=Check("下午或晚上",Flag(values,"evening"));
        var am=Clock(Str(values,"morningTime","08:00"));
        var pm=Clock(Str(values,"eveningTime","21:00"));
        var voice=Check("听取语音原声",Flag(values,"voice"));
        var vision=Check("理解图片",Flag(values,"vision"));
        var stickers=Check("聊天时搭配表情和小卡片",Flag(values,"stickers"));
        voice.IsEnabled=report["features"]?["audio"]?.ToString()!="false";
        var panel=Form(Info(together?"微信与 QQ 共用问候和多媒体开关。问候只发一份，优先最近聊天的平台。":"修改"+Label(main)+"的偏好。"),
            Subhead("问候时间 · 北京时间"),morning,am,evening,pm,Info("私聊单独安排的定时任务不受问候开关影响。"),
            Subhead("语音与图片"),voice,vision,stickers,Info("开启听音、识图或自动朗读后，原件或文字会交给相应服务，可能产生费用。"));
        var modes=new[]{"manual","replies","auto"};
        var speech=new Dictionary<string,ComboBox>();
        var bubble=Check("QQ 优先使用语音气泡",channels["QQ"]?["values"]?["native"]?.GetValue<bool>()??true);
        foreach(var side in together?sides:new[]{main}){
            var mode=Str(channels[side]?["values"],"speech");
            if(mode=="")continue;
            var menu=Choices(Label(side)+"朗读方式",Math.Max(0,Array.IndexOf(modes,mode)),"仅按要求","收到语音时酌情回复","日常聊天中自然选择");
            menu.IsEnabled=report["features"]?["speech"]?.ToString()!="false";
            speech[side]=menu;panel.Children.Add(menu);
            if(side=="QQ")panel.Children.Add(bubble);
            if(!menu.IsEnabled)panel.Children.Add(Info("当前部署未配置朗读服务。"));
        }
        while(await Confirm("问候与多媒体",panel,"保存")){
            if(am.Time.TotalHours>=12||pm.Time.TotalHours<12){
                panel.Children.Insert(0,Info("早上请选择 12:00 之前，晚上请选择 12:00 之后。"));
                if(panel.Parent is ScrollViewer viewer)viewer.Content=null;
                continue;
            }
            values["morningTime"]=am.Time.ToString(@"hh\:mm");
            values["eveningTime"]=pm.Time.ToString(@"hh\:mm");
            values["morning"]=morning.IsChecked==true;values["evening"]=evening.IsChecked==true;
            values["voice"]=voice.IsChecked==true;values["vision"]=vision.IsChecked==true;values["stickers"]=stickers.IsChecked==true;
            if(speech.TryGetValue(main,out var box))values["speech"]=modes[box.SelectedIndex];
            if(main=="QQ")values["native"]=bubble.IsChecked==true;
            var save=Obj(new{platform=main,revision=Str(current,"revision"),values});
            if(together){
                var other=sides.First(s=>s!=main);
                var secondary=Obj(new{revision=Str(channels[other],"revision")});
                if(speech.TryGetValue(other,out var otherMode))secondary["speech"]=modes[otherMode.SelectedIndex];
                if(other=="QQ")secondary["native"]=bubble.IsChecked==true;
                save["secondary"]=secondary;
            }
            await InvokeAsync("channel",save);
            await RefreshData("问候和多媒体偏好已保存。");break;
        }
    }
    private async Task CompanionOptions()
    {
        var status=await InvokeAsync("companion");
        var values=status["values"]!.DeepClone().AsObject();
        var panel=Form(Info("北京时间 10:00–20:00，每天最多两次额外联系。早晚问候和生词独立安排。"));
        var switches=new Dictionary<string,CheckBox>();
        void Opt(string key,string label){
            if(!values.ContainsKey(key))return;
            var box=Check(label,Flag(values,key));switches[key]=box;panel.Children.Add(box);
        }
        Opt("enabled","允许 Alex 主动联系");
        var resume=Check("提前结束免打扰");
        if(Str(status,"quietUntil","0")!="0")panel.Children.Add(resume);
        if(Flag(status,"waiting"))panel.Children.Add(Info("正在等你回应，暂不追发。"));
        Opt("WeChat","微信");Opt("QQ","QQ");
        Opt("adaptive","跟随我的聊天习惯");Opt("follow","跟进最近的事和未聊完的话题");
        if(Flag(status,"ai"))Opt("smart","结合近期聊天和笔记主动思考，可能计费");
        panel.Children.Add(Subhead("资讯与发现"));
        Opt("news","按兴趣分享资讯");Opt("explore","探索其他兴趣");
        foreach(var (key,title) in new[]{("tech","科技与开发"),("games","游戏"),("markets","财经"),("cars","汽车与赛车"),
            ("travel","旅行与户外"),("photo","摄影"),("science","科学与太空"),("culture","文化与艺术"),("music","音乐"),
            ("film","影视与动漫"),("food","美食与烘焙"),("sports","体育与健身")})Opt(key,title);
        var topics=new TextBox{Header="公开搜索主题 · 每行一个英文关键词，最多 20 个",AcceptsReturn=true,MinHeight=85,MaxLength=1620,TextWrapping=TextWrapping.Wrap};
        var consent=Check("允许把以上公开关键词发送给 Google 新闻");
        if(Flag(status,"customTopics")){
            topics.Text=string.Join("\n",values["custom"]!.AsArray().Select(n=>n!.ToString()));
            consent.IsChecked=topics.Text.Length>0;
            topics.TextChanged+=(_,_)=>{if(topics.FocusState!=FocusState.Unfocused)consent.IsChecked=false;};
            panel.Children.Add(topics);panel.Children.Add(consent);
        }else Opt("more","其他栏目");
        if(!await Confirm("主动陪伴",panel,"保存"))return;
        foreach(var item in switches)values[item.Key]=item.Value.IsChecked==true;
        if(Flag(status,"customTopics")){
            var lines=topics.Text.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries|StringSplitOptions.TrimEntries);
            if(lines.Length>0&&consent.IsChecked!=true){Status.Text="未同意公开搜索，未提交更改。";return;}
            values["custom"]=System.Text.Json.JsonSerializer.SerializeToNode(lines);
        }
        await InvokeAsync("setCompanion",new{values,revision=Str(status,"revision"),resume=resume.IsChecked==true,consent=consent.IsChecked==true});
        await RefreshData("主动陪伴偏好已保存。");
    }
    private async Task ImportWords()
    {
        var input=new TextBox{Header="粘贴生词，每行一个",AcceptsReturn=true,TextWrapping=TextWrapping.Wrap,MinHeight=140,MaxHeight=250};
        var dialog=Dialog("导入生词",Form(input,Info("重复导入只新增未收录的词，保留已有复习进度。")),"导入文字");
        dialog.SecondaryButtonText="截图或 PDF";
        var result=await ShowPrivate(dialog);
        if(result==ContentDialogResult.None)return;
        if(result==ContentDialogResult.Secondary){
            if(!model.Remote){Status.Text="文件识别需连接机器人。";return;}
            var file=await PickFile(".pdf",".png",".jpg",".jpeg",".webp");
            if(file==null||!await Confirm("识别生词",file.Name+"\n文件会发送到机器人和识别服务，可能计费。只选择生词表，勿含个人信息。","同意识别"))return;
            var mime=file.FileType.ToLowerInvariant() switch{".pdf"=>"application/pdf",".png"=>"image/png",".webp"=>"image/webp",_=>"image/jpeg"};
            try{
                await Upload(file,4194304);
                var recognised=await InvokeAsync("wordFile",new{mime,consent=true});
                input=new TextBox{AcceptsReturn=true,MaxHeight=260,Text=string.Join("\n",recognised["words"]!.AsArray().Select(w=>w!.ToString()))};
                if(!await Confirm("检查识别结果",input,"增量导入"))return;
            }finally{await CancelTransfer();}
        }
        int added=0;
        var words=input.Text.Replace('\r','\n').Split('\n',StringSplitOptions.TrimEntries|StringSplitOptions.RemoveEmptyEntries);
        if(words.Length==0)return;
        foreach(var batch in words.Chunk(80)){
            var response=await InvokeAsync("wordAdd",new{text=string.Join("\n",batch)});
            added+=Num(response,"added");
        }
        await RefreshData($"新增 {added} 个生词，已有单词保留复习进度。");
    }
    private async Task Book(bool growth)
    {
        int page=0;
        while(model.Connected){
            var data=await InvokeAsync(growth?"speaking":"words",new{page});
            int total=Num(data,"total"),size=growth?20:30;
            var panel=Form(Info(growth?$"近 7 天收到 {data["week"]} 条建议，其中跟读 {data["attempts"]} 次。共 {total} 条记录。":
                $"共 {total} 个词，{data["due"]} 个到期或待学。导入整本会自动去重。"));
            if(growth)foreach(var t in data["topics"]!.AsArray())
                panel.Children.Add(Info($"{t!["target"]}   ·   {t["focus"]}   {t["n"]} 次反馈，{t["clearCount"]} 次清晰"));
            var commands=new List<string>();
            if(!growth)commands.Add("导入");
            commands.Add(Flag(data,"paused")?"恢复":"暂停");
            if(page>0)commands.Add("上一页");
            if((page+1)*size<total)commands.Add("下一页");
            if(total>0)commands.Add("清空");
            string? choice=null;
            var bar=new StackPanel{Orientation=Orientation.Horizontal,Spacing=6};panel.Children.Add(bar);
            foreach(var cmd in commands){
                var b=new Button{Content=cmd,Padding=new Thickness(10,5,10,5)};
                b.Click+=(_,_)=>{choice=cmd;privateDialog?.Hide();};
                bar.Children.Add(b);
            }
            JsonNode? chosen=null;
            foreach(var item in data["rows"]!.AsArray()){
                var line=new Grid{ColumnSpacing=12};
                line.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
                line.ColumnDefinitions.Add(new ColumnDefinition{Width=GridLength.Auto});
                var remove=new Button{Content="移除"};
                remove.Click+=(_,_)=>{chosen=item;choice="移除";privateDialog?.Hide();};
                Grid.SetColumn(remove,1);
                var text=growth?$"{item!["phrase"]}   ·   {item["platform"]}\n{item["tip"]}":$"{item!["word"]}   ·   {item["due"]}   ·   忘记 {item["misses"]} 次";
                line.Children.Add(Info(text));line.Children.Add(remove);panel.Children.Add(line);
            }
            await ShowPrivate(Dialog((growth?"英语成长":"生词本")+"  ·  "+(page+1),new ScrollViewer{Content=panel,MaxHeight=Math.Max(150,Root.ActualHeight-215),Padding=new Thickness(0,0,12,0)}));
            if(choice==null)return;
            if(choice=="导入"){await ImportWords();return;}
            if(choice=="上一页"){page--;continue;}
            if(choice=="下一页"){page++;continue;}
            if(choice=="移除"){
                if(!await Confirm("移除这条记录？",Str(chosen,growth?"phrase":"word")+"\n保留原聊天，此操作无法撤销。","移除"))continue;
                if(growth)await InvokeAsync("speakingDelete",new{id=Num(chosen,"id")});
                else await InvokeAsync("wordRemove",new{word=Str(chosen,"word")});
                if(total-page*size==1&&page>0)page--;
            }else if(choice=="清空"){
                if(!await Confirm("清空全部记录？",growth?"清空口语建议和跟读结果。":"清空生词和复习进度。","继续验证"))continue;
                await VerifiedAsync(growth?"speakingClear":"wordClear");page=0;
            }else await InvokeAsync(growth?"speakingPause":"wordPause",new{value=choice=="暂停"});
            model.Invalidate();
        }
    }
}
