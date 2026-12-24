using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Automation.Peers;
using Microsoft.UI.Xaml.Automation.Provider;

namespace Alex.Native;

public sealed partial class Shell
{
    private async Task VerifyFeatureReport(){
        var info=Obj(new{cloud=true,history=true,linked=true,target="test-only",rows=new object[]{
            new{key="chat",mode="remote",model="demo-chat",host="云端聊天服务"},
            new{key="speech",mode="remote",model=WorkerModel("speech"),host="Workers AI"},
            new{key="image",mode="remote",model=WorkerModel("image"),host="Workers AI"},
            new{key="audio",mode="remote",model="demo-audio",host="云端聊天服务"},
            new{key="vision",mode="disabled"},new{key="pdf",mode="missing"}
        }});
        var health=Obj(new{activity=new{
            chat=new{at=1767225600000L,calls=20,failed=0,ok=true},
            speech=new{at=1767225600000L,calls=5,failed=1,ok=false,reason="access"},
            pdf=new{at=1767225600000L,calls=2,failed=0,ok=true}
        }});
        var reports=info["rows"]!.AsArray().Select(r=>DescribeFeature(r!,health)).ToArray();
        Require(reports[0].Good&&reports[1].Attention&&reports[1].Hint.Contains("授权"),"recent outcomes");
        Require(reports[2].State=="已配置"&&!reports[2].Good&&reports[5].State=="未配置","static config before history");
        Require(DescribeFeature(Obj(new{key="audio",mode="failed",status=429}),null).Hint.Contains("额度"),"quota action");
        var previous=Obj(new{rows=new[]{"chat","speech","image"}.Select(key=>new{key,mode="passed",testedAt=Environment.TickCount64,model="test"})});
        var next=Obj(new{rows=new[]{"chat","speech","image"}.Select(key=>new{key,mode="test",model=key=="image"?"other":"test"})});
        ReuseChecks(previous,next,"speech");
        Require(Flag(next["rows"]![0],"reused")&&!Flag(next["rows"]![1],"reused")&&!Flag(next["rows"]![2],"reused"),"retest changed routes only");
        var patch=TargetPatch(Obj(new{nickname="Sky",style="test",level="test",profileOrigin="https://example.invalid"}),
            Obj(new{speechModel="voice-test"}),null,null,"example-worker");
        Require(patch["extras"]!.AsObject().Count==1&&patch["choice"]==null&&patch["credentials"]==null&&Str(patch,"confirm")=="example-worker","narrow repair");
        var setup=Obj(new{extras=new{imageModel="disabled"},credentials=new{model="demo-chat"}});
        ApplyChoices(setup,Obj(new{candidates=new[]{"image","speech"}}),new HashSet<string>{"speech","vision"});
        Require(Str(setup["extras"],"speechModel")=="demo-chat"&&Str(setup["extras"],"imageModel")=="disabled"&&Flag(setup["extras"],"initialVision")&&!Flag(setup["extras"],"initialAudio"),"opt-in flags");
        foreach(bool linked in new[]{false,true}){
            ThemeClick(linked?NightTheme:DayTheme,new RoutedEventArgs());
            var open=ReviewChecks(info,health,false,linked,new HashSet<string>());
            await Task.Delay(350);
            if(open.IsFaulted)await open;
            Require(privateDialog!=null,"feature report");
            var scroll=(ScrollViewer)privateDialog!.Content;
            var container=(StackPanel)scroll.Content;
            Require(container.ActualWidth>300&&HasText(container,"最近失败"),"diagnostics layout "+container.ActualWidth);
            await Capture(linked?"checks-dark":"checks-light",scroll);
            var card=container.Children.OfType<Grid>().First();
            var action=((StackPanel)card.Children[1]).Children.OfType<Button>().First();
            Require(action.Content.ToString()==(linked?"查看指引":"去配置"),"repair CTA");
            ((IInvokeProvider)new ButtonAutomationPeer(action).GetPattern(PatternInterface.Invoke)).Invoke();
            Require(await open.WaitAsync(TimeSpan.FromSeconds(3))=="speech","feature routing");
        }
        ThemeClick(DayTheme,new RoutedEventArgs());
    }
}
