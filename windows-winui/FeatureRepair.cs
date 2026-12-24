using System;
using System.Diagnostics;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private static string WorkerModel(string key)=>key switch{
        "speech"=>"@cf/deepgram/aura-2-en","image"=>"@cf/black-forest-labs/flux-1-schnell",_=>""
    };
    private static string Binding(string key)=>key switch{
        "chat"=>"MODEL","speech"=>"TTS_MODEL","image"=>"IMAGE_MODEL","audio"=>"AUDIO_MODEL","vision"=>"VISION_MODEL","pdf"=>"PDF_MODEL",_=>throw new OperationError("invalid")
    };
    private async Task<bool> LinkedGuidance(string key,JsonObject info){
        string target=Str(info,"target");
        var panel=Form(Info("此连接保留原部署配置。请在原部署中核对下面的项目，勿将密钥发到聊天中。"));
        if(target!=""){panel.Children.Add(Subhead("Worker 名称"));panel.Children.Add(CommandLine(target));}
        panel.Children.Add(Subhead("配置名称"));panel.Children.Add(CommandLine(Binding(key)));
        string detail=key switch{
            "chat"=>"检查聊天模型、接口地址与主密钥的权限。更改前确认当前使用的服务商。",
            "speech"=>"使用内置语音时需要 AI 绑定与下方模型。合成成功后，仍要核对朗读开关和平台是否支持语音气泡。",
            "image"=>"使用内置生图时需要 AI 绑定与下方模型。图片理解和生成使用不同接口。",
            "vision"=>"默认沿用主模型。确认模型支持图片输入，并在平台开关中允许看图。",
            "audio"=>"默认沿用主模型。确认模型支持原声输入，并在平台开关中允许听音。",
            _=>"核对文档提取模型或 Workers AI 的 AI 绑定。也可直接粘贴生词。"
        };
        panel.Children.Add(Info(detail));
        if(WorkerModel(key)!="")panel.Children.Add(CommandLine(WorkerModel(key)));
        if(key!="chat")panel.Children.Add(Info("若已配置独立服务，请优先检查 SERVICE_"+key.ToUpperInvariant()+"。"));
        if(target!=""){
            var go=CheckAction("打开 Cloudflare 控制台","用浏览器打开 Cloudflare 控制台",()=>{
                try{Process.Start(new ProcessStartInfo("https://dash.cloudflare.com/"){UseShellExecute=true});}
                catch{CheckStatus("无法启动系统浏览器。");}
            });
            panel.Children.Add(go);
        }
        panel.Children.Add(Info("配置变化后可重新核对。历史调用结果可能仍来自修改前。"));
        var dialog=Dialog(FeatureTitles[key]+" · 检查指引",new ScrollViewer{Content=panel,MaxHeight=Math.Max(160,Root.ActualHeight-235)},"重新核对");
        if(model.Connected&&key is "audio" or "vision" or "speech")dialog.SecondaryButtonText="平台开关";
        var result=await ShowPrivate(dialog);
        if(result==ContentDialogResult.Secondary){await ChannelOptions();return true;}
        return result==ContentDialogResult.Primary;
    }

    private static JsonObject TargetPatch(JsonNode config,JsonObject extras,JsonObject? services,JsonObject? credentials,string target){
        var patch=Obj(new{extras});
        if(target!="")patch["confirm"]=target;
        else patch["choice"]=Obj(new{nickname=Str(config,"nickname"),style=Str(config,"style"),level=Str(config,"level")});
        if(services!=null)patch["services"]=services.DeepClone();
        if(credentials!=null)patch["credentials"]=credentials.DeepClone();
        return patch;
    }

    private async Task<bool> RepairFeature(string key,bool setup,bool cloud,JsonObject info){
        var target=cloud?Str(info,"target"):"";
        var saved=cloud?await Control("cloudInspect"):state;
        if(cloud&&(Flag(saved,"linked")||target==""||target!=Str(saved,"target")))throw new OperationError("cloudChanged");
        var config=setup?draft["extras"]:saved["settings"];
        if(config==null)throw new OperationError("missing");
        var extras=new JsonObject();
        JsonObject? services=null,credentials=null;
        var title=FeatureTitles[key];
        var version=cloud?await CloudVersion():null;
        if(cloud&&(Flag(version,"blocked")||Str(version,"target")!=target||Str(version,"revision")==""||Str(version,"snapshot")==""))
            throw new OperationError("cloudChanged");
        if(key=="chat"){
            if(!cloudMode){
                var login=Choices("接入方式",0,"API 密钥","ChatGPT 账号");
                if(!await Confirm("更换主模型",login,"继续"))return false;
                if(login.SelectedIndex==1){
                    credentials=await AccountLogin();if(credentials==null)return false;
                }
            }
            if(credentials==null){
                var old=setup?draft["credentials"]:state;
                var url=Field("HTTPS 接口地址",Str(old,"base","https://api.openai.com/v1"),512);
                var secret=Secret("API 密钥");var name=Field("聊天模型",Str(old,"model"));
                url.TextChanged+=(_,_)=>secret.Password="";
                if(!await Confirm("配置文字聊天",Form(url,secret,name,Info("请重新填写密钥。保存到运行中的机器人时会向此接口发送 Hi 进行核验，可能计费。")),"继续"))return false;
                credentials=ServiceFields(url,secret,name);
            }
        }else{
            var setting=key+"Model";
            var row=info["rows"]!.AsArray().First(r=>Str(r,"key")==key)!;
            var current=Str(config,setting);
            var existingService=setup?draft["services"]?[key]:state["services"]?[key];
            bool independent=existingService!=null||Flag(row,"independent")||saved["independent"]?.AsArray().Any(n=>n?.ToString()==key)==true;
            bool plan=Flag(info,"plan");
            bool builtin=cloudMode&&key is "image" or "speech" or "pdf";
            var options=new System.Collections.Generic.List<(string Id,string Label)>();
            if(!plan)options.Add(("primary","使用主服务的模型"));
            options.Add(("independent","独立 API 服务"));
            if(builtin)options.Add(("builtin","Cloudflare Workers AI"));
            if(key is "speech" or "image")options.Add(("disable","关闭该功能"));
            var preferred=independent||plan?"independent":builtin&&(current==WorkerModel(key)||current=="disabled"||current==""&&Flag(config,"workersAI"))?"builtin":"primary";
            var mode=Choices("服务来源",Math.Max(0,options.FindIndex(o=>o.Id==preferred)),options.Select(o=>o.Label).ToArray());
            var modelId=Field(title+"模型",current=="disabled"||current.StartsWith("@cf/")?"":current);
            var address=Field("独立 HTTPS 接口",Str(existingService,"base"),512);
            var secret=Secret("独立 API 密钥");
            var serviceId=Field("独立服务模型",Str(existingService,"model"));
            address.TextChanged+=(_,_)=>secret.Password="";
            var voice=Field("音色 · 可选",Str(existingService,"voice",Str(config,"voice")));
            var hint=Info("");var form=Form(mode,hint,modelId,address,secret,serviceId,voice);
            void Adjust(){
                var id=options[mode.SelectedIndex].Id;
                modelId.Visibility=ShowIf(id=="primary");
                address.Visibility=secret.Visibility=serviceId.Visibility=ShowIf(id=="independent");
                voice.Visibility=ShowIf(key=="speech"&&id!="disable");
                hint.Text=id switch{
                    "builtin"=>key=="pdf"?"启用 AI 绑定并使用内置文档提取。":"启用 AI 绑定并使用 "+WorkerModel(key),
                    "disable"=>"停止使用此功能。独立服务配置也将移除。",
                    "independent"=>"对应内容会交给此服务，可能另行计费。请重新填写密钥。",
                    _=>key is "audio" or "vision"?"留空则沿用主模型。":"填写主服务提供的专用模型名称。"
                };
                if(independent&&id is "builtin" or "primary")hint.Text+=" 将移除此项原有独立服务。";
            }
            Adjust();mode.SelectionChanged+=(_,_)=>Adjust();
            if(!await Confirm("配置"+title,form,setup?"更新草稿":"继续"))return false;
            var route=options[mode.SelectedIndex].Id;
            if(route=="independent"){
                var entry=ServiceFields(address,secret,serviceId);entry["consent"]=true;
                if(key=="speech")entry["voice"]=voice.Text.Trim();
                services=new JsonObject{[key]=entry};
            }else{
                if(independent)services=new JsonObject{[key]=null};
                var value=route switch{"builtin"=>WorkerModel(key),"disable"=>"disabled",_=>modelId.Text.Trim()};
                if(route=="primary"&&(value==""&&key is "image" or "speech" or "pdf"||value.StartsWith("@cf/")||value=="disabled"||value.Any(char.IsWhiteSpace)))
                    throw new OperationError("mediaFields");
                extras[setting]=value;
                if(route=="builtin")extras["workersAI"]=true;
                if(key=="speech"&&route!="disable")extras["voice"]=voice.Text.Trim();
            }
        }
        if(setup){
            var copy=draft.DeepClone().AsObject();
            foreach(var (k,v) in extras)copy["extras"]![k]=v?.DeepClone();
            if(services!=null){
                copy["services"]??=new JsonObject();
                if(services[key]==null)copy["services"]!.AsObject().Remove(key);
                else copy["services"]![key]=services[key]!.DeepClone();
            }
            if(credentials!=null)copy["credentials"]=credentials;
            draft=copy;return true;
        }
        var change=TargetPatch(config,extras,services,credentials,target);
        string warning=key=="chat"?"更换主服务可能关闭原有多媒体路由，需重新检查授权。":"仅调整这项服务，平台开关单独管理。";
        warning+=cloud?"\n将使用内置核心 "+Str(version,"build")+" 重新部署当前 Worker。可能产生服务费用，收信会短暂中断。":
            Flag(state,"persist")?"\n凭据会写入受限但未加密的常驻文件，机器人将重新连接。":"\n临时运行仅在内存保存，机器人将重新连接。";
        if(!await Confirm("应用"+title+"设置",Form(Subhead(BotName+" · "+LocationName),Info(target==""?warning:target+"\n"+warning)),cloud?"确认部署":"保存并应用"))return false;
        var latest=await Admin("bots",new{op="list"});
        if(Str(latest,"current")!=BotId)throw new OperationError("lifeChanged");
        if(cloud){
            var check=await Control("cloudInspect");
            var live=await CloudVersion();
            if(Flag(live,"blocked")||new[]{"target","revision","snapshot","build"}.Any(k=>Str(version,k)!=Str(live,k)))throw new OperationError("cloudChanged");
            if(Flag(check,"linked")||Str(check,"target")!=target||!JsonNode.DeepEquals(config,check["settings"])||
                !JsonNode.DeepEquals(saved["independent"],check["independent"]))throw new OperationError("cloudChanged");
        }else{
            var now=await Control("status");
            if(Str(now,"runId")!=Str(saved,"runId")||!JsonNode.DeepEquals(config,now["settings"]))throw new OperationError("lifeChanged");
        }
        await Control(cloud?"cloudUpdate":"update",change);
        return true;
    }
    private static JsonObject ServiceFields(TextBox address,PasswordBox secret,TextBox modelId){
        var url=address.Text.Trim();var key=secret.Password.Trim();secret.Password="";
        var name=modelId.Text.Trim();
        if(!Uri.TryCreate(url,UriKind.Absolute,out var uri)||uri.Scheme!="https"||uri.UserInfo!=""||uri.Query!=""||uri.Fragment!=""||
            key==""||key.Any(char.IsWhiteSpace)||name==""||name.Any(char.IsWhiteSpace))throw new OperationError("mediaFields");
        return Obj(new{@base=url,key,model=name});
    }
}
