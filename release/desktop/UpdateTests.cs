// Standalone, offline test process. Never included in the shipped launcher.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]
[assembly:System.Reflection.AssemblyInformationalVersion("0.6.3-rc.26")]
sealed class UpdateTests : HttpMessageHandler {
    const string version="1.0.0";
    string envelope,binary,mode;
    int downloads,parts;
    static void Require(bool ok,string what){if(!ok)throw new Exception(what);}
    static string Entry(string v,bool preview=false,bool draft=false){
        return new JavaScriptSerializer().Serialize(new{tag_name="v"+v,prerelease=preview,draft=draft,
            assets=new[]{new{id=42,name=UpdateCore.Metadata,state="uploaded"},new{id=43,name="Alex-Community-"+v+"-win-x64.exe",state="uploaded"}}});
    }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken token){
        var uri=req.RequestUri;
        const string prefix="https://github.com/handan74/Alex-EnglishRobot-community/releases/download/v"+version+"/";
        Require(req.Method==HttpMethod.Get,"GET");
        if(uri.AbsoluteUri.StartsWith(UpdateClient.Mirror,StringComparison.Ordinal)){
            Require(UpdateCore.Personal?req.Headers.Authorization.ToString()=="Bearer "+new string('a',64):req.Headers.Authorization==null,"independent credential");
            Require(mode=="primary"||mode=="forged"||mode=="missing"||mode=="limit"||mode=="empty","unexpected Cloudflare fallback");
            if(mode=="primary"||mode=="forged"){
                if(uri.AbsoluteUri==UpdateClient.Mirror+"latest.json")
                    return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(mode=="forged"?"{}":envelope)});
                Require(uri.AbsoluteUri==UpdateClient.Mirror+"v"+version+"/"+Path.GetFileName(binary),"signed path");
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StreamContent(File.OpenRead(binary))});
            }
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        }
        if(mode=="primary"||mode=="forged")return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        if(UpdateCore.Personal&&uri.Host=="api.github.com"){
            Require(req.Headers.Authorization.ToString()=="Bearer local-fixture","private auth");
            if(uri.AbsolutePath.Contains("/assets/"))Require(req.Headers.Accept.ToString()=="application/octet-stream","asset format");
        }else Require(req.Headers.Authorization==null,"no token in redirects or public checks");
        var reply=new HttpResponseMessage(HttpStatusCode.OK);
        if(uri.AbsoluteUri=="https://api.github.com/repos/handan74/Alex-EnglishRobot-community/releases?per_page=50"){
            if(mode=="missing")reply.StatusCode=HttpStatusCode.NotFound;
            if(mode=="limit")reply.StatusCode=(HttpStatusCode)429;
            reply.Content=new StringContent(mode=="empty"?"[]":"["+Entry(version,false)+"]");
        }else if(uri.AbsoluteUri==(UpdateCore.Personal?"https://api.github.com/repos/"+UpdateCore.Repo+"/releases/assets/42":prefix+UpdateCore.Metadata)){
            reply.Content=new StringContent(mode=="bad"?envelope.Replace("signature","invalid"):envelope);
        }else if(uri.AbsoluteUri==(UpdateCore.Personal?"https://api.github.com/repos/"+UpdateCore.Repo+"/releases/assets/43":prefix+Path.GetFileName(binary))){
            downloads++;
            reply.StatusCode=HttpStatusCode.Redirect;
            reply.Headers.Location=new Uri(mode=="redirect"?"https://example.invalid/other":"https://release-assets.githubusercontent.com/test");
        }else if(uri.AbsoluteUri=="https://release-assets.githubusercontent.com/test"){
            if(mode.StartsWith("range")){
                var requested=System.Linq.Enumerable.Single(req.Headers.Range.Ranges);
                long start=requested.From.Value,end=requested.To.Value;
                long size=new FileInfo(binary).Length;
                byte[] block=new byte[end-start+1];
                using(var input=File.OpenRead(binary)){
                    input.Position=start;
                    Require(input.Read(block,0,block.Length)==block.Length,"range fixture");
                }
                Interlocked.Increment(ref parts);
                if(mode=="rangeCorrupt"&&start>0)block[0]^=1;
                reply.StatusCode=HttpStatusCode.PartialContent;
                reply.Content=new ByteArrayContent(block,0,block.Length-(mode=="rangeShort"&&start==0?1:0));
                reply.Content.Headers.ContentRange=new System.Net.Http.Headers.ContentRangeHeaderValue(
                    start,end,mode=="rangeLength"?size+1:size);
            }else if(mode=="corrupt"){
                var bytes=File.ReadAllBytes(binary);bytes[64]^=1;reply.Content=new ByteArrayContent(bytes);
            }else if(mode=="partial")reply.Content=new ByteArrayContent(new byte[512]);
            else reply.Content=new StreamContent(File.OpenRead(binary));
        }else throw new Exception("unexpected URL");
        return Task.FromResult(reply);
    }
    static void Reject<T>(Action action) where T:Exception{
        try{action();}catch(T){return;}
        throw new Exception("expected "+typeof(T).Name);
    }
    void Run(string root){
        var token=CancellationToken.None;
        string list="["+Entry("0.6.3-rc.5")+","+Entry("0.7.0-rc.1",true)+","+Entry("0.6.3")+","+Entry("0.8.0",false,true)+"]";
        Require(UpdateClient.Select(list,"0.6.2")=="0.6.3","stable");
        Require(UpdateClient.Select(list,"0.6.3-rc.26")=="0.7.0-rc.1","test");
        Require(UpdateClient.Select(list,"0.6.3")==null,"no downgrade");
        Require(UpdateClient.Select("["+Entry(version,false)+"]",version)==null,"same");
        Require(UpdateCore.Newer("0.6.3-rc.39",version)&&!UpdateCore.Newer(version,"0.6.3")&&!UpdateCore.Newer(version,"0.6.3-rc.7"),"rank");
        Require(UpdateCore.Rank("1.0.0/other")==null,"unsafe tag");
        Reject<UpdateClient.Notice>(()=>UpdateClient.Select("["+Entry(version).Replace("-x64.exe","-arm64.exe")+"]",UpdateCore.Current));
        Console.WriteLine("PASS release selection, stable/RC, architecture and no downgrade");
        using(var client=new UpdateClient(this)){
            foreach(string scenario in new[]{"missing","limit","empty"}){
                mode=scenario;
                Reject<UpdateClient.Notice>(()=>client.Check(token).GetAwaiter().GetResult());
            }
            mode="bad";
            Reject<InvalidDataException>(()=>client.Check(token).GetAwaiter().GetResult());
            mode="";
            var item=client.Check(token).GetAwaiter().GetResult();
            Require(item.version==version,"signature");
            Console.WriteLine("PASS release source, missing repo, rate limit, signature and signed metadata");
            string target=UpdateCore.Binary(root,item);
            foreach(string scenario in new[]{"redirect","partial","corrupt","cancel","rangeLength","rangeShort","rangeCorrupt","rangeCancel"}){
                mode=scenario;
                using(var stop=new CancellationTokenSource()){
                    bool cancel=mode=="cancel"||mode=="rangeCancel";
                    Action stage=()=>client.Stage(root,item,p=>{if(p>0&&cancel)stop.Cancel();},stop.Token).GetAwaiter().GetResult();
                    if(cancel)Reject<OperationCanceledException>(stage);
                    else Reject<InvalidDataException>(stage);
                }
                Require(!File.Exists(target)&&UpdateCore.Read(root,"staged.json")==null&&Directory.GetFiles(UpdateCore.Folder(root),"*.part").Length==0,"cleanup");
            }
            Console.WriteLine("PASS unsafe redirect, interrupted, modified and cancelled downloads");
            mode="range";
            parts=0;
            int last=0;
            client.Stage(root,item,p=>{Require(p>=last,"progress");last=p;},token).GetAwaiter().GetResult();
            Require(parts>1&&parts<=8,"bounded parallel ranges");
            Console.WriteLine("PASS ranged transfer, length, cancellation and full hash");
            mode="";
            Require(last==100&&UpdateCore.Read(root,"staged.json").version==version&&UpdateCore.Read(root,"active.json")==null,"stage");
            int before=downloads;
            client.Stage(root,item,null,token).GetAwaiter().GetResult();
            Require(before==downloads,"cache reuse");
            File.WriteAllText(target,"bad");
            Reject<InvalidDataException>(()=>UpdateCore.Launch(root,true));
            client.Stage(root,item,null,token).GetAwaiter().GetResult();
            Require(UpdateClient.Cached(root,item)&&downloads==before+1,"repair");
            Console.WriteLine("PASS actual EXE hash, version, cache reuse, tamper detection and repair");
            mode="forged";
            Reject<InvalidDataException>(()=>client.Check(token).GetAwaiter().GetResult());
            mode="primary";
            var primary=client.Check(token).GetAwaiter().GetResult();
            string isolated=Path.Combine(root,"mirror");
            client.Stage(isolated,primary,null,token).GetAwaiter().GetResult();
            Require(UpdateClient.Cached(isolated,primary),"mirror staging");
            Console.WriteLine("PASS independent mirror, isolated credentials, bad signatures rejected");
        }
    }
    static int Main(string[] args){
        try{
            Environment.SetEnvironmentVariable(UpdateCore.TokenName,"local-fixture");
            Environment.SetEnvironmentVariable(UpdateCore.ReadName,new string('a',64));
            UpdateCore.IsolateCredentials();
            var t=new UpdateTests{binary=args[0],envelope=File.ReadAllText(args[1])};
            var exe=System.Reflection.Assembly.ReflectionOnlyLoadFrom(t.binary);
            var target=System.Reflection.CustomAttributeData.GetCustomAttributes(exe);
            Require(System.Linq.Enumerable.Any(target,a=>a.AttributeType.FullName=="System.Runtime.Versioning.TargetFrameworkAttribute" &&
                (string)a.ConstructorArguments[0].Value==AppDomain.CurrentDomain.SetupInformation.TargetFrameworkName),"launcher TLS target");
            bool legacy;
            Require(!AppContext.TryGetSwitch("Switch.System.Net.DontEnableSystemDefaultTlsVersions",out legacy)||!legacy,"legacy TLS");
            Console.WriteLine("PASS launcher and update tests target system TLS");
            t.Run(args[2]);
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
    }
}
