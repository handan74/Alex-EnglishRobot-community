using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Alex.Native;

public sealed partial class Shell
{
    private JsonObject? reviewed;
    private static TextBox Field(string title,string value="",int max=160)=>new(){Header=title,Text=value,MaxLength=max};
    private static PasswordBox Secret(string label)=>new(){Header=label,MaxLength=2048,PasswordRevealMode=PasswordRevealMode.Hidden};
    private static readonly Dictionary<string,string> FeatureTitles=new(){
        ["chat"]="文字聊天",["vision"]="图片理解",["audio"]="原声听音",["speech"]="语音合成",["image"]="图片生成",["pdf"]="PDF 识别"
    };
    private async Task<bool> Configure(bool edit=false){
        var s=state["settings"]??state["choice"]??init["saved"];
        var choice=draft["choice"]??s;
        var styles=init["styles"]!.AsArray();var levels=init["levels"]!.AsArray();
        var name=Field("机器人英文名",Str(choice,"nickname","Alex"),20);
        ComboBox Select(JsonArray items,string key,string header){
            var labels=items.Select(i=>i![1]!.ToString()).ToArray();
            return Choices(header,Math.Max(0,Array.FindIndex(items.ToArray(),i=>i![0]!.ToString()==Str(choice,key))),labels);
        }
        var tone=Select(styles,"style","聊天风格");var level=Select(levels,"level","英语难度");
        var form=Form(name,tone,level);
        var source=Choices("模型接入",!cloudMode&&Str(draft["credentials"],"kind")=="chatgpt"?1:0,"API 密钥","ChatGPT 账号");
        if(!edit&& !cloudMode)form.Children.Add(source);
        if(!edit)form.Children.Add(Info(cloudMode?"Cloudflare 使用 API 密钥。模型调用可能计费。":
            "ChatGPT 账号受 OpenAI 授权范围和额度限制。使用前会展示具体限制。"));
        var persist=Check("常驻运行，保存到当前设备受限文件（未加密）",Flag(draft,"persist"));
        if(!cloudMode&&!edit&&!Existing)form.Children.Add(persist);
        if(!await Confirm(edit?"调整风格和媒体":"配置机器人",form,"下一步"))return false;
        var d=draft.DeepClone().AsObject();
        d["choice"]=Obj(new{nickname=name.Text.Trim(),style=styles[tone.SelectedIndex]![0]!.ToString(),level=levels[level.SelectedIndex]![0]!.ToString()});
        d["persist"]=persist.IsChecked==true;
        if(!edit){
            if(source.SelectedIndex==1){
                var credentials=await AccountLogin();
                if(credentials==null)return false;
                d["credentials"]=credentials;
            }else{
                var old=d["credentials"];
                var url=Field("API 地址",Str(old,"base",Str(state,"base","https://api.openai.com/v1")),512);
                var key=Secret("API 密钥");key.Password=Str(old,"key");
                var modelName=Field("聊天模型",Str(old,"model",Str(state,"model")));
                var options=new ComboBox{PlaceholderText="选择服务商返回的模型",HorizontalAlignment=HorizontalAlignment.Stretch};
                string[] available=[];
                modelName.TextChanged+=(_,_)=>{
                    var query=modelName.Text.Trim();
                    if(available.Length>0)options.ItemsSource=available.Where(v=>v.Contains(query,StringComparison.OrdinalIgnoreCase)).ToArray();
                };
                options.SelectionChanged+=(_,_)=>{if(options.SelectedItem is string value)modelName.Text=value;};
                var load=new Button{Content="获取模型列表"};
                var official=new Button{Content="填入 OpenAI 官方 API 地址"};
                official.Click+=(_,_)=>{key.Password="";url.Text="https://api.openai.com/v1";};
                url.TextChanged+=(_,_)=>{key.Password="";available=[];options.ItemsSource=null;};
                var speed=new Button{Content="连接测速 · 发送 Hi"};
                var busy=new ProgressRing{IsActive=false,Visibility=Visibility.Collapsed,Width=18,Height=18};
                var result=Info("只向上方服务发送密钥。测速和试聊可能计费。");
                JsonObject FieldsNow()=>Obj(new{credentials=new{key=key.Password.Trim(),model=modelName.Text.Trim(),@base=url.Text.Trim()}});
                async Task Probe(bool list){
                    load.IsEnabled=speed.IsEnabled=false;Spin(busy,true);
                    result.Text=list?"正在获取模型列表…":"正在测试连接…";
                    try{
                        var data=FieldsNow();
                        if(list){
                            var answer=await Admin("models",data);
                            available=answer["names"]!.AsArray().Select(n=>n!.ToString()).ToArray();
                            options.ItemsSource=available;
                            result.Text="已获取模型，请选择或手动输入。";
                        }else{
                            data["consent"]=true;
                            var response=await Admin("probe",data);
                            result.Text="文字连接成功 · "+Str(response,"elapsedMs")+" ms";
                        }
                    }catch(Exception ex){result.Text=Explain(ex);}
                    finally{load.IsEnabled=speed.IsEnabled=true;Spin(busy,false);}
                }
                load.Click+=async (_,_)=>await Probe(true);speed.Click+=async (_,_)=>await Probe(false);
                var buttons=Form(load,speed,busy);buttons.Orientation=Orientation.Horizontal;
                if(!await Confirm("模型与测速",Form(url,official,key,buttons,options,modelName,result),"使用此模型"))return false;
                if(key.Password.Trim()==""||modelName.Text.Trim()==""||!Uri.TryCreate(url.Text.Trim(),UriKind.Absolute,out var u)||u.Scheme!="https"||u.UserInfo!="")
                    throw new OperationError("probeFields");
                d["credentials"]=FieldsNow()["credentials"]!.DeepClone();key.Password="";
            }
        }
        var media=(d["extras"]??s??new JsonObject()).DeepClone();
        var extras=new JsonObject();
        var modelFields=new Dictionary<string,TextBox>();
        var advanced=Form(Info("留空时，听音与看图尝试主模型。语音合成、图片生成和文档识别可在自检后单独启用。"));
        foreach(var item in FeatureTitles.Where(e=>e.Key!="chat")){
            string current=Str(media,item.Key+"Model");
            var field=Field(item.Value+"模型",current=="disabled"?"":current);
            modelFields[item.Key]=field;advanced.Children.Add(field);
        }
        var voice=Field("朗读音色",Str(media,"voice"));
        advanced.Children.Add(voice);
        var ai=Check("启用 Workers AI，可能计费",Flag(media,"workersAI"));
        if(cloudMode)advanced.Children.Add(ai);
        var custom=Check("配置独立的媒体接口");
        advanced.Children.Add(custom);
        if(!await Confirm("多媒体模型",advanced,"继续"))return false;
        foreach(var item in modelFields){
            string value=item.Value.Text.Trim();
            extras[item.Key+"Model"]=value==""&&item.Key is "speech" or "image"?"disabled":value;
        }
        extras["voice"]=voice.Text.Trim();
        if(cloudMode)extras["workersAI"]=ai.IsChecked==true;
        d["extras"]=extras;
        if(custom.IsChecked==true){
            var services=d["services"]?.DeepClone().AsObject()??new JsonObject();
            while(true){
                var kinds=FeatureTitles.Keys.Where(k=>k!="chat").ToArray();
                var kind=Choices("独立服务",0,kinds.Select(k=>FeatureTitles[k]).ToArray());
                var host=Field("HTTPS 服务地址","",512);var secret=Secret("独立密钥");var other=Field("模型名");
                var color=Field("音色（仅朗读）");
                var remove=Check("取消本项独立服务，恢复默认路由");
                var more=Check("保存后再配置另一项");
                if(!await Confirm("独立服务",Form(kind,host,secret,other,color,remove,more,Info("启用后会将对应的文本、录音、照片或文件交给此服务，可能计费。")),"同意并使用"))return false;
                var k=kinds[kind.SelectedIndex];
                var entry=Obj(new{@base=host.Text.Trim(),key=secret.Password.Trim(),model=other.Text.Trim(),consent=true});
                if(k=="speech")entry["voice"]=color.Text.Trim();
                services[k]=remove.IsChecked==true?null:entry;
                if(more.IsChecked!=true)break;
            }
            d["services"]=services;
        }
        reviewed=null;draft=d;SetupInfo.Text=Str(d["choice"],"nickname")+"  ·  "+Str(d["credentials"],"model",Str(state,"model"))+"  ·  未提交";
        return true;
    }
    private async Task<JsonObject?> AccountLogin(){
        var users=(await Admin("chatgpt",new{op="accounts"}))["users"]!.AsArray();
        var pick=Choices("选择账号",0,new[]{"添加账号"}.Concat(users.Select(u=>Str(u,"label"))).ToArray());
        var dialog=Dialog("ChatGPT 账号",new ScrollViewer{MaxHeight=Math.Max(180,Root.ActualHeight-200),Content=Form(pick,
            Subhead("OpenAI 官方授权范围与当前接入限制"),
            Info("• 浏览器中登录，使用账号获准的模型与额度。\n• 原声听音与发音纠正需要独立听音接口。\n• 朗读和 AI 生图需要独立服务。\n• 暂不支持直接分析视频。看图取决于模型。"),
            Info("运行设备会保留注册映射。临时模式只在内存中保留登录凭据，常驻模式使用受限文件。独立服务可能另外计费。"))},"继续");
        if(users.Count>0)dialog.SecondaryButtonText="退出所选账号";
        var choice=await ShowPrivate(dialog);
        if(choice==ContentDialogResult.None)return null;
        var user=pick.SelectedIndex==0?null:users[pick.SelectedIndex-1];
        string? id=user?["id"]?.ToString();
        if(choice==ContentDialogResult.Secondary){
            if(id!=null&&await Confirm("退出账号？","使用该账号的机器人可能停止回复。","退出"))await Admin("chatgpt",new{op="logout",account=id});
            return null;
        }
        if(user==null||!Flag(user,"signed")||!Flag(user,"enabled")){
            var begin=await Admin("chatgpt",new{op="begin",account=id});
            var uri=new Uri(Str(begin,"url"));
            if(uri.Scheme!="https"||uri.Host!="auth.openai.com"||uri.UserInfo!=""||!uri.IsDefaultPort)throw new OperationError("planAuth");
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});
            var attempt=Str(begin,"attempt");
            try{
                if(!await Confirm("在浏览器完成授权","授权完成后返回此窗口。","已授权"))return null;
                for(int i=0;i<20;i++){
                    var poll=await Admin("chatgpt",new{op="poll",attempt});
                    if(Str(poll,"phase")=="done"){id=Str(poll,"account");break;}
                    await Task.Delay(700);
                }
            }finally{await Admin("chatgpt",new{op="cancel",attempt});}
        }else if(Flag(user,"limited"))await Admin("chatgpt",new{op="retry",account=id});
        var models=(await Admin("chatgpt",new{op="models",account=id}))["models"]!.AsArray();
        if(models.Count==0)throw new OperationError("planModel");
        var names=Choices("聊天模型",0,models.Select(m=>Str(m,"name")).ToArray());
        if(!await Confirm("选择账号模型",names))return null;
        return Obj(new{kind="chatgpt",account=id,model=Str(models[names.SelectedIndex],"slug")});
    }
    private async Task Trial(){
        var d=Obj(new{credentials=draft["credentials"],choice=draft["choice"]});
        if(!await Confirm("模型试聊","向所选模型发送 Hi 和后续试聊内容，可能计费。试聊不进入正式聊天记录。","开始"))return;
        var start=await Admin("connect",d);
        try{
            string history="Alex   "+Str(start,"greeting");
            for(;;){
                var input=new TextBox{Header="试聊消息",MaxLength=500,AcceptsReturn=true};
                var log=Info(history);log.IsTextSelectionEnabled=true;
                if(!await Confirm("试聊 · 非正式对话",Form(log,input),"发送")||input.Text.Trim()=="")break;
                var reply=await Admin("message",new{text=input.Text,choice=draft["choice"]});
                history+="\n\n我   "+input.Text+"\n\nAlex   "+string.Join("\n",reply["replies"]!.AsArray().Select(r=>Str(r,"text","[图片]")));
            }
        }finally{await Admin("reset");}
    }
    private async void ModelClick(object sender,RoutedEventArgs args)=>await SetupTask(async()=>{
        if(!await Configure())return;
        if(!Existing&&!await Diagnostics(true))return;
        await Trial();
    });
}
