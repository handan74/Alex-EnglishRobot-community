using System;
using System.Globalization;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;

namespace Alex.Native;

public sealed partial class Shell
{
    private static string OperationLabel(string key)=>key switch{
        "tick"=>"定时触发","poll"=>"微信轮询","gateway"=>"QQ 连接","send"=>"文字发送","upload"=>"媒体上传",
        "media"=>"媒体发送","note"=>"语音气泡","encode"=>"语音转码","chat"=>"文字聊天","vision"=>"图片理解","listen"=>"原声听音",
        "outreach"=>"主动思考","cards"=>"生成词卡","scan"=>"截图识词","pdf"=>"PDF 识别","tts"=>"语音合成","draw"=>"绘图",
        "access"=>"授权异常","limit"=>"服务限流","service"=>"上游服务异常","rejected"=>"请求被拒绝","timeout"=>"请求超时",
        "format"=>"返回格式异常","network"=>"网络异常",_=>"其他"
    };
    private static string DateAt(JsonNode? n)=>long.TryParse(Str(n,"at"),out var t)&&t>0?
        DateTimeOffset.FromUnixTimeMilliseconds(t).ToOffset(TimeSpan.FromHours(8)).ToString("MM-dd HH:mm"):"未知";
    private StackPanel BreakdownPanel(){
        var info=JsonNode.Parse(model.Data!.Payload.GetRawText())!;
        var total=info["total"];
        var form=Form(Info($"北京时间   {info["start"]}  至  {info["end"]}"));
        if(Flag(info,"partial"))form.Children.Add(Info("部分统计写入失败，汇总可能不完整。"));
        if(info["issue"] is JsonNode problem){
            form.Children.Add(Subhead("最近一次异常"));
            form.Children.Add(Info(DateAt(problem)+"    "+OperationLabel(Str(problem,"kind"))+" · "+OperationLabel(Str(problem,"reason"))));
        }
        string Price(JsonNode? row){
            var values=info["costs"]!.AsArray().Select(c=>Str(c,"currency")).Where(k=>row?[k]!=null)
                .Select(k=>k+" "+(row![k]!.GetValue<decimal>()/1000000000m).ToString("0.#########")).ToList();
            var unknown=Num(row,"calls")-Num(row,"priced");
            if(unknown>0)values.Add(unknown+" 次金额未知");
            return string.Join(" · ",values);
        }
        form.Children.Add(Subhead("用量与费用"));
        form.Children.Add(Info($"{total?["metered"]??0} / {total?["calls"]??0} 次调用返回 Token。仅计入服务明确返回的费用。"));
        void AddRows(string key){
            var rows=info[key]!.AsObject().AsEnumerable();
            if(key=="daily")rows=rows.Reverse();
            foreach(var (name,row) in rows){
                var title=key=="daily"?name:OperationLabel(name);
                form.Children.Add(Info($"{title}    {row?["calls"]} 次  ·  失败 {row?["failed"]??0}  ·  {Str(row,"tokens","未知")} Token\n"+Price(row)));
            }
        }
        AddRows("services");
        form.Children.Add(Subhead("上传与发送"));
        foreach(var (name,signal) in info["status"]!.AsObject())
            form.Children.Add(Info(OperationLabel(name)+"  ·  "+DateAt(signal)+(Flag(signal,"ok")?" 正常":" 异常")));
        foreach(var (side,group) in info["traffic"]!.AsObject()){
            foreach(var (name,row) in group!.AsObject())
                form.Children.Add(Info((side=="qq"?"QQ":"微信")+" · "+OperationLabel(name)+"    成功 "+(Num(row,"calls")-Num(row,"failed"))+"  ·  失败 "+Num(row,"failed")+"  ·  "+DateAt(row)));
        }
        form.Children.Add(Info("平台受理不代表手机已显示或播放。重试与回退分别统计。"));
        form.Children.Add(Subhead("每日明细"));AddRows("daily");return form;
    }
    private async void DetailsClick(object sender,RoutedEventArgs e)=>await ManageAsync(async()=>{
        if(model.Data!=null&&Nav.SelectedIndex==0)await Confirm("运行与用量",BreakdownPanel(),"完成");
    });
    private async void CalendarClick(object sender,RoutedEventArgs e)=>await ManageAsync(async()=>{
        var filter=model.History;
        string month=filter.Day.Length>=7?filter.Day[..7]:"";
        while(model.Connected){
            var info=await InvokeAsync("calendar",new{filter.Q,filter.Platform,month});
            if(!DateTime.TryParseExact(Str(info,"month")+"-01","yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out var date))return;
            var days=info["days"]!.AsArray();
            var buttons=new Grid{ColumnSpacing=4,RowSpacing=4};
            for(int i=0;i<7;i++){buttons.ColumnDefinitions.Add(new());buttons.RowDefinitions.Add(new(){Height=GridLength.Auto});}
            void Add(FrameworkElement element,int index){
                Grid.SetColumn(element,index%7);Grid.SetRow(element,index/7);buttons.Children.Add(element);
            }
            for(int i=0;i<7;i++)Add(new TextBlock{Text="一二三四五六日"[i].ToString(),HorizontalAlignment=HorizontalAlignment.Center},i);
            string? chosen=null;
            void Select(string value){chosen=value;privateDialog?.Hide();}
            for(int i=0;i<DateTime.DaysInMonth(date.Year,date.Month);i++){
                var day=date.AddDays(i).ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);
                var hit=days.FirstOrDefault(d=>Str(d,"day")==day);
                var button=new ToggleButton{Content=(i+1).ToString(),MinWidth=32,HorizontalAlignment=HorizontalAlignment.Stretch,
                    Padding=new Thickness(4),IsEnabled=hit!=null,IsChecked=day==filter.Day};
                if(hit!=null){
                    ToolTipService.SetToolTip(button,Str(hit,"total")+" 条  ·  "+Str(hit,"snippet"));
                    button.Click+=(_,_)=>Select(day);
                }
                Add(button,7+((int)date.DayOfWeek+6)%7+i);
            }
            var form=Form(Info("仅可选择符合当前平台与关键词的日期。"),buttons);
            foreach(var row in days){
                var day=Str(row,"day");
                var shortcut=new HyperlinkButton{Content=new TextBlock{Text=day[5..]+"  ·  "+Str(row,"total")+" 条    "+Str(row,"snippet"),TextTrimming=TextTrimming.CharacterEllipsis},MaxWidth=355};
                shortcut.Click+=(_,_)=>Select(day);form.Children.Add(shortcut);
            }
            var dialog=Dialog(date.ToString("yyyy 年 M 月"),new ScrollViewer{Content=form,MaxHeight=Math.Max(175,Root.ActualHeight-210)},"上个月");
            dialog.SecondaryButtonText="下个月";
            dialog.IsPrimaryButtonEnabled=string.CompareOrdinal(Str(info,"first"),Str(info,"month")+"-01")<0&&Str(info,"first")!="";
            dialog.IsSecondaryButtonEnabled=string.CompareOrdinal(Str(info,"last"),Str(info,"month")+"-31")>0;
            var result=await ShowPrivate(dialog);
            if(chosen!=null&&model.Connected){
                priorFilter=null;SetFilter(new(filter.Q,filter.Platform,chosen));
                await model.SelectAsync(1);return;
            }
            if(result==ContentDialogResult.None)return;
            month=date.AddMonths(result==ContentDialogResult.Primary?-1:1).ToString("yyyy-MM",CultureInfo.InvariantCulture);
        }
    });
}
