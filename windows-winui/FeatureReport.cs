using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Automation;
using Windows.Media.Core;
using Windows.Media.Playback;
using Windows.Storage.Streams;
using Windows.UI;

namespace Alex.Native;

public sealed partial class Shell
{
    private sealed record CheckRow(string Key,string Mode,string State,string Route,string Hint,bool Attention=false,bool Good=false);
    private static string FailureText(JsonNode row){
        string problem=Str(row,"issue",Str(row,"reason"));
        if(problem=="speechEncoding")return "音频无法转为语音气泡，请核对 MP3 输出格式。";
        return Str(row,"status") switch{
            "401" or "403"=>"服务拒绝授权，请核对密钥和模型权限。",
            "404"=>"接口或模型不存在，请核对服务地址和模型名。",
            "400"=>"请求不兼容，请核对模型、输入格式或音色。",
            "413"=>"服务拒收样例文件，请检查上传大小限制。",
            "429"=>"请求过于频繁或额度不足，请检查用量后再试。",
            "500"=>"服务端暂时异常，请稍后重试。",
            _=>problem switch{
                "access" or "planExpired" or "planAuth" or "planScope" or "planDenied"=>"请检查授权和账号权限，必要时重新登录。",
                "limit" or "planRate" or "planLimit"=>"请检查服务额度或限流，稍后再试。",
                "network"=>"连接失败，请检查网络和接口地址。",
                "timeout"=>"服务响应超时，可能已计费。没有自动重试。",
                "planCapability" or "rejected"=>"请求被拒绝，请核对模型能力和接口格式。",
                "format"=>"返回格式不符合要求，请检查接口兼容性。",
                "service"=>"服务端暂时异常，请稍后重试。",
                _=>"请检查服务连接、模型名称和可用额度。"
            }
        };
    }
    private static string MissingText(string key)=>key switch{
        "speech"=>"需要支持语音合成的模型与音色。听音能力不能代替朗读。",
        "image"=>"需要图片生成服务。能识别图片的模型未必能生图。",
        "audio"=>"需接入能听原声的模型，才能评价发音。",
        "vision"=>"请连接支持图片输入的模型。",
        "pdf"=>"可接入文档识别服务，或直接粘贴生词。",
        _=>"请核对主模型名称、服务地址与授权。"
    };
    private static CheckRow DescribeFeature(JsonNode row,JsonObject? health){
        var key=Str(row,"key");var mode=Str(row,"mode");
        var name=Str(row,"model");
        if(name=="已保存的模型")name=Str(health,"model");
        var route=string.Join(" · ",new[]{Str(row,"host"),name,Str(row,"voice")}.Where(s=>s!=""));
        if(Flag(row,"independent"))route="独立服务 · "+route;
        if(Flag(row,"defaultModel"))route+=" · 默认模型";
        if(Flag(row,"reusesMain"))route+=" · 沿用主模型";
        if(mode=="passed"){
            var text=key switch{"audio"=>"正确识别提示音","image"=>"收到有效图片","speech"=>"已完成语音转码","pdf"=>"已提取样例单词","vision"=>"正确识别颜色",_=>"收到有效回复"};
            return new(key,mode,Flag(row,"reused")?"刚刚通过":"实测通过",route,text+" · "+Str(row,"ms")+" ms",Good:true);
        }
        if(mode=="failed")return new(key,mode,"实测失败",route,FailureText(row),true);
        if(mode=="uncertain")return new(key,mode,"结果异常",route,"能连接，但返回内容未匹配样例。请核对模型能力。",true);
        if(mode=="missing")return new(key,mode,"未配置",route,MissingText(key),true);
        if(mode=="disabled")return new(key,mode,"已关闭",route,"如有需要，可重新配置此功能。");
        if(mode=="unsupported")return new(key,mode,"不兼容",route,"当前模型不支持这条服务路径，请更换模型。",true);
        if(mode=="test"||mode=="skipped")return new(key,mode,"未实测",route,mode=="skipped"?"请先修复文字聊天。":"点击重新检测可使用固定样例实测。");
        var history=health?["activity"]?[key];
        if(history!=null){
            var success=Flag(history,"ok");
            var detail=DateAt(history)+" · 7 天内 "+Str(history,"calls")+" 次，失败 "+Str(history,"failed")+" 次";
            if(!success)detail+="\n"+FailureText(history);
            return new(key,mode,success?"最近成功":"最近失败",route,detail,!success,success);
        }
        if(mode=="unknown")return new(key,mode,"需核对",route,"服务配置受保护，无法从部署信息确认当前状态。",true);
        if(mode=="unreported")return new(key,mode,"无记录",route,"近 7 天无调用记录。请在管理该机器人的设备上核对配置。");
        return new(key,mode,"已配置",route,health==null?"当前未进行实测。":"近 7 天无可用调用记录。");
    }

    private SolidColorBrush BadgeBrush(bool good,bool warning,bool dark){
        var color=good?Accent(dark):warning?Mix(Rgb(218,142,55),Accent(dark),.18):Mix(dark?Rgb(196,210,208):Rgb(72,90,88),Accent(dark),.08);
        return new SolidColorBrush(color);
    }
    private static Button CheckAction(string label,string name,Action action){
        var button=new Button{Content=label,Padding=new Thickness(10,5,10,5),FontSize=13,CornerRadius=new CornerRadius(8)};
        AutomationProperties.SetName(button,name);
        button.Click+=(_,_)=>action();return button;
    }
    private StackPanel ReportBody(IReadOnlyList<CheckRow> rows,JsonObject info,bool setup,bool linked,Action<string> pick,Action? play){
        bool dark=Root.ActualTheme==ElementTheme.Dark;
        var high=new Windows.UI.ViewManagement.AccessibilitySettings().HighContrast;
        int attention=rows.Count(r=>r.Attention);
        int good=rows.Count(r=>r.Good);
        var headline=Subhead($"{rows.Count} 项能力    ·    {good} 项{(Flag(info,"cloud")?"近期成功":"实测通过")}    ·    {attention} 项需处理");
        headline.Margin=new Thickness(0);
        var panel=Form(headline);
        var note=Flag(info,"cloud")?
            (Flag(info,"history")?"已核对部署和近 7 天的调用结果。历史成功不保证当前配置仍可用，也无法确认手机已收到。":"仅核对云端配置，没有调用模型。进入已授权的日常管理可查看近期调用结果。"):
            "仅“实测通过”表示本轮固定样例验证成功。不会向聊天平台发送测试消息。";
        if(Flag(info,"partial"))note+=" 部分统计缺失。";
        if(Flag(info,"activityOnly"))note="仅依据近 7 天的授权用量。当前无法核对部署配置。";
        if(Flag(info,"changed")&&Flag(info,"cloud"))note+=" 刚调整过配置，历史结果可能来自修改前。";
        if(rows.Any(r=>r.State=="刚刚通过"))note+=" 未变更的通过项沿用 5 分钟内的结果。";
        if(Flag(info,"running")==false&&info["running"]!=null)note+=" 当前机器人已停用，检测结果仅代表模型能力。";
        var caption=Info(note);caption.FontSize=13;panel.Children.Add(caption);
        foreach(var r in rows.OrderByDescending(r=>r.Attention)){
            var card=new Grid{ColumnSpacing=10,Padding=new Thickness(12,10,12,10),CornerRadius=new CornerRadius(10)};
            if(!high)card.Background=new SolidColorBrush(dark?Color.FromArgb(255,49,55,54):Color.FromArgb(255,241,245,244));
            card.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
            card.ColumnDefinitions.Add(new ColumnDefinition{Width=GridLength.Auto});
            var title=Info(FeatureTitles[r.Key]);title.FontWeight=Microsoft.UI.Text.FontWeights.SemiBold;
            var mark=Info(r.State);mark.FontSize=13;mark.VerticalAlignment=VerticalAlignment.Center;
            if(!high)mark.Foreground=BadgeBrush(r.Good,r.Attention,dark);
            var line=Form(title,mark);line.Orientation=Orientation.Horizontal;line.Spacing=14;
            var body=Form(line);body.Spacing=3;
            if(r.Route!=""){
                var route=Info(r.Route);route.FontSize=12;route.IsTextSelectionEnabled=true;
                route.TextWrapping=TextWrapping.Wrap;body.Children.Add(route);
            }
            var hint=Info(r.Hint);hint.FontSize=13;body.Children.Add(hint);
            var label=linked?"查看指引":r.Attention||r.Mode=="disabled"?"去配置":"调整";
            var edit=CheckAction(label,label+" · "+FeatureTitles[r.Key],()=>pick(r.Key));
            var buttons=Form(edit);buttons.VerticalAlignment=VerticalAlignment.Center;buttons.Spacing=6;
            if(r.Key=="speech"&&play!=null)buttons.Children.Add(CheckAction("试听","试听固定样音",play));
            Grid.SetColumn(buttons,1);card.Children.Add(body);card.Children.Add(buttons);panel.Children.Add(card);
        }
        if(setup)return panel;
        var channels=info["channels"]?.AsArray();
        if(channels?.Count>0){
            panel.Children.Add(Subhead("平台与开关"));
            foreach(var ch in channels){
                var status=Str(ch,"mode") switch{"missing"=>"未接入","stopped"=>"已停用","pair"=>"等待配对","polling"=>"收信中","retry"=>"正在重试","online"=>"在线","bound"=>"已绑定",_=>"连接中"};
                var text=Str(ch,"name")+" · "+status;
                if(ch?["audio"]!=null)text+=(Flag(ch,"audio")?" · 听音开启":" · 听音关闭")+(Flag(ch,"vision")?" · 看图开启":" · 看图关闭");
                text+=Str(ch,"speech") switch{"manual"=>" · 按要求朗读","replies"=>" · 收到语音时朗读","auto"=>" · 自动选择朗读",_=>""};
                panel.Children.Add(Info(text));
            }
        }
        if(linked)panel.Children.Add(Info("原部署受保护。登录后可调整平台开关，服务绑定由原部署管理。"));
        return panel;
    }

    private async Task<string> ReviewChecks(JsonObject info,JsonObject? health,bool setup,bool linked,HashSet<string> selected){
        var rows=info["rows"]!.AsArray().Select(n=>DescribeFeature(n!,health)).ToArray();
        var offer=rows.Where(r=>r.Key!="chat"&&(r.Mode=="passed"||r.Mode=="remote"&&r.Route.StartsWith("Workers AI"))).ToArray();
        var sample=info["rows"]!.AsArray().Select(n=>Str(n,"sample")).FirstOrDefault(s=>s!="");
        using var stream=sample!=null?new InMemoryRandomAccessStream():null;
        using var player=sample!=null?new MediaPlayer():null;
        if(sample!=null){
            using(var writer=new DataWriter(stream!)){writer.WriteBytes(Convert.FromBase64String(sample));await writer.StoreAsync();writer.DetachStream();}
            stream!.Seek(0);player!.Source=MediaSource.CreateFromStream(stream,"audio/mpeg");
        }
        string choice="";
        var dialog=Dialog("功能自检","",setup?"应用选择":"重新检测");
        dialog.CloseButtonText=setup?"取消":"完成";
        dialog.Resources["ContentDialogMaxWidth"]=Math.Clamp(Root.ActualWidth-90,440,670);
        void Pick(string key){choice=key;dialog.Hide();}
        var panel=ReportBody(rows,info,setup,linked,Pick,player==null?null:()=>player.Play());
        var checks=new Dictionary<string,CheckBox>();
        if(!setup&&model.Connected&&(model.Managed||Flag(info,"activityOnly")))dialog.SecondaryButtonText="平台开关";
        if(setup){
            dialog.SecondaryButtonText="重新检测";
            dialog.IsPrimaryButtonEnabled=rows.Any(r=>r.Key=="chat"&&r.Mode=="passed");
            if(!dialog.IsPrimaryButtonEnabled)panel.Children.Insert(0,Info("文字聊天需先通过检测，才能完成接入。"));
            if(offer.Length>0){
                panel.Children.Add(Subhead("希望启用的功能"));
                panel.Children.Add(Info("勾选后相应内容将交给服务商处理，可能计费。"+(offer.Any(r=>r.Key=="pdf"&&r.Mode=="remote")?"内置文档提取随 AI 绑定启用。":"")));
                foreach(var r in offer){
                    if(r.Key=="pdf"&&r.Mode=="remote")continue;
                    var box=Check(FeatureTitles[r.Key]+(r.Mode=="remote"?"（云端未实测）":""),selected.Contains(r.Key));
                    checks[r.Key]=box;panel.Children.Add(box);
                }
            }
        }
        dialog.Content=new ScrollViewer{Content=panel,MaxHeight=Math.Max(175,Root.ActualHeight-230),Padding=new Thickness(0,0,12,0)};
        var result=await ShowPrivate(dialog);
        selected.Clear();
        foreach(var (key,box) in checks)if(box.IsChecked==true)selected.Add(key);
        if(choice!="")return choice;
        if(result==ContentDialogResult.Primary)return setup?"apply":"retry";
        return result==ContentDialogResult.Secondary?(setup?"retry":"channels"):"";
    }
}
