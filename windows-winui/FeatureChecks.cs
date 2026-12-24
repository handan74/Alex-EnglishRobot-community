using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private async void RunChecksClick(object sender,RoutedEventArgs args){
        if(!ready||working||privateDialog!=null)return;
        var daily=Daily.Visibility==Visibility.Visible;
        await SetupTask(async()=>{
            if(daily&&!model.Managed){
                if(model.Connected){
                    try{await Diagnostics(false,true);}
                    catch(OperationError e) when(e.Message=="locked"){await model.ResetAsync("登录已过期，请重新连接后检查。");}
                }
                else Status.Text="请先登录要检测的机器人。";
                return;
            }
            var current=BotId;
            await Inspect();
            if(model.Managed&&current!=BotId)throw new OperationError("lifeChanged");
            if(Flag(state,"saved")&&!Flag(state,"active")){
                if(!await Confirm("机器人尚未加载",sshMode?"继续将加载服务器上的常驻配置并启动收信。":"加载常驻配置后才能检查模型。会恢复此前正在运行的机器人，已停用的机器人仍保持停用。",sshMode?"启动并检查":"加载配置"))return;
                await Control(sshMode?"resume":"resumeSaved");await Inspect();
            }
            if(!Existing&&draft["credentials"]==null&&!await Configure())return;
            try{await Diagnostics(!Existing);}
            catch(OperationError e) when(e.Message=="locked"){
                await model.ResetAsync("登录已过期，请重新连接后检查。");
            }
        });
    }
    private void CheckStatus(string message){
        Notice.Text=message;
        if(Daily.Visibility==Visibility.Visible)Status.Text=message;
    }
    private async Task<JsonObject?> AddEvidence(JsonObject report){
        if(!model.Connected||(!model.Managed&&!Flag(report,"activityOnly")))return null;
        try{
            var health=await InvokeAsync("health");
            report["history"]=true;report["partial"]=Flag(health,"partial");
            foreach(var row in report["rows"]!.AsArray()){
                if(Str(row,"model")=="已保存的模型")row!["model"]=Str(health,"model");
            }
            try{
                var channelInfo=await InvokeAsync("channels");
                var channels=channelInfo["channels"]!.AsObject();
                foreach(var item in report["rows"]!.AsArray()){
                    var flag=Str(item,"key") switch{"speech"=>"speech","image"=>"draw","audio"=>"audio",_=>null};
                    if(flag!=null&&channelInfo["features"]?[flag]?.GetValue<bool>()==false)
                        item!["mode"]="disabled";
                }
                var list=new JsonArray();
                foreach(var (id,channel) in channels){
                    var v=channel!["values"]!;
                    list.Add(Obj(new{name=id=="QQ"?"QQ":"微信",mode="bound",audio=Flag(v,"voice"),vision=Flag(v,"vision"),speech=Str(v,"speech")}));
                }
                report["channels"]=list;
            }catch(OperationError e) when(e.Message!="locked"){}
            return health;
        }catch(OperationError e) when(e.Message!="locked"&&!Flag(report,"activityOnly")){return null;}
    }
    private static void ApplyChoices(JsonObject fields,JsonObject info,HashSet<string> selected){
        var extras=fields["extras"]!.AsObject();
        var candidates=info["candidates"]!.AsArray().Select(k=>k!.ToString()).ToHashSet();
        foreach(var key in FeatureTitles.Keys.Where(k=>k!="chat")){
            var on=selected.Contains(key);
            if(key=="vision"||key=="audio")extras[key=="vision"?"initialVision":"initialAudio"]=on;
            if(!on&&fields["services"] is JsonObject independent)independent.Remove(key);
            if(candidates.Contains(key)&&on)extras[key+"Model"]=Str(fields["credentials"],"model");
            if(!on)extras[key+"Model"]=key is "image" or "speech"?"disabled":"";
        }
    }
    private static void ReuseChecks(JsonObject prior,JsonObject next,string edited){
        if(edited=="chat")return;
        foreach(var node in next["rows"]!.AsArray()){
            if(node is not JsonObject row||Str(row,"mode")!="test"||Str(row,"key")==edited)continue;
            var old=prior["rows"]!.AsArray().FirstOrDefault(n=>Str(n,"key")==Str(row,"key"));
            if(old==null||Str(old,"mode")!="passed"||old["testedAt"]==null||
                Environment.TickCount64-old["testedAt"]!.GetValue<long>()>=300000)continue;
            if(new[]{"host","model","voice","independent"}.Any(k=>Str(old,k)!=Str(row,k)))continue;
            row["mode"]="passed";row["reused"]=true;
            foreach(var k in new[]{"sample","ms","testedAt"})row[k]=old[k]?.DeepClone();
        }
    }
    private async Task<bool> CheckSamples(JsonObject report,bool setup){
        var tests=report["rows"]!.AsArray().Where(r=>Str(r,"mode")=="test").ToArray();
        if(tests.Length==0)return true;
        var prompt=Form(Info(string.Join("、",tests.Select(t=>FeatureTitles[Str(t,"key")]))),
            Info("只向所选服务发送固定样例，不使用历史聊天，也不会发送私聊消息。测试可能产生费用。"));
        var dialog=Dialog("一键检测",prompt,"开始检测");
        dialog.SecondaryButtonText="仅查看配置";
        var answer=await ShowPrivate(dialog);
        if(answer==ContentDialogResult.None)return false;
        if(answer==ContentDialogResult.Secondary)return true;
        bool skip=false;
        for(int i=0;i<tests.Length;i++){
            var row=tests[i]!.AsObject();
            if(skip){row["mode"]="skipped";continue;}
            var key=Str(row,"key");
            CheckStatus($"正在检测 {FeatureTitles[key]}   {i+1} / {tests.Length}");
            var result=await Control("probeFeature",Obj(new{ticket=Str(report,"ticket"),key,consent=true}));
            foreach(var k in new[]{"mode","ms","status","issue","sample"})row[k]=result[k]?.DeepClone();
            row["testedAt"]=Environment.TickCount64;
            skip=setup&&key=="chat"&&Str(row,"mode")!="passed";
        }
        return true;
    }
    private async Task<bool> Diagnostics(bool useDraft,bool activityOnly=false){
        bool cloud=!activityOnly&&Flag(state,"cloud");
        var selected=new HashSet<string>();
        var bot=BotId;
        var active=model.Connected?model.Client:null;
        var changed=false;
        JsonObject? previous=null;
        var edited="";
        while(!exiting){
            if(bot!=BotId||active!=null&&(!model.Connected||model.Client!=active))return false;
            CheckStatus(cloud?"正在核对 Cloudflare 服务与近期调用…":"正在读取功能配置…");
            JsonObject info;
            if(activityOnly){
                info=Obj(new{cloud=true,activityOnly=true,linked=true,rows=FeatureTitles.Keys.Select(key=>new{key,mode="unreported"})});
            }else{
                if(cloud)await EnsureCloud();
                var data=useDraft?draft.DeepClone().AsObject():new JsonObject();
                data["scope"]=cloud?"cloud":useDraft?"draft":"live";
                data["cloud"]=cloudMode;data["tryMain"]=useDraft;
                info=await Control("diagnose",data);
                if(cloud&&Str(info,"target")!=Str(state["deployment"],"target"))throw new OperationError("cloudChanged");
            }
            var ticket=Str(info,"ticket");
            try{
                if(previous!=null){ReuseChecks(previous,info,edited);previous=null;}
                if(!await CheckSamples(info,useDraft)){
                    CheckStatus(changed?(useDraft?"草稿已更新，尚未复检。":"配置已保存，尚未复检。"):"已取消检测。");return false;
                }
            }finally{if(ticket!="")await Control("closeChecks",Obj(new{ticket}));}
            var health=cloud||activityOnly?await AddEvidence(info):null;
            var linked=Flag(info,"linked")||cloud&&Flag(state["deployment"],"linked");
            if(changed)info["changed"]=true;
            CheckStatus("已完成本次检查。");
            while(!exiting){
                if(active!=null&&(!model.Connected||model.Client!=active))return false;
                var choice=await ReviewChecks(info,health,useDraft,linked,selected);
                if(choice=="")return !useDraft;
                if(choice=="apply"){
                    if(!useDraft||!info["rows"]!.AsArray().Any(r=>Str(r,"key")=="chat"&&Str(r,"mode")=="passed"))return false;
                    ApplyChoices(draft,info,selected);reviewed=draft;return true;
                }
                if(choice=="retry")break;
                try{
                    if(choice=="channels"){
                        await ChannelOptions();
                        if(!cloud&&!activityOnly)previous=info;
                        edited="channels";break;
                    }
                    if(linked){
                        if(await LinkedGuidance(choice,info))break;
                        continue;
                    }
                    if(!await RepairFeature(choice,useDraft,cloud,info))continue;
                    if(!cloud){previous=info;edited=choice;}
                    selected.Remove(choice);
                    changed=true;
                    if(!useDraft){await Inspect();model.Invalidate();}
                    break;
                }catch(OperationCanceledException){continue;}
                catch(OperationError e) when(e.Message!="locked"){
                    await Confirm("未能应用更改",Explain(e)+"\n请重新核对当前配置，再决定是否重试。","返回自检");
                    break;
                }
            }
        }
        return false;
    }
}
