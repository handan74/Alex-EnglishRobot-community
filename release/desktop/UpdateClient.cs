using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;

// Neither the renderer nor release JSON supplies a download URL.
internal sealed class UpdateClient : IDisposable {
    internal sealed class Notice : Exception {internal Notice(string message):base(message){}}
    sealed class Asset { public long id{get;set;} public string name{get;set;} public string state{get;set;} }
    sealed class Release {
        public string tag_name{get;set;}
        public bool draft{get;set;}
        public bool prerelease{get;set;}
        public Asset[] assets{get;set;}
    }
    const string Api="https://api.github.com/repos/"+UpdateCore.Repo+"/releases?per_page=50";
    const string AssetApi="https://api.github.com/repos/"+UpdateCore.Repo+"/releases/assets/";
    const string Download="https://github.com/"+UpdateCore.Repo+"/releases/download/v";
    internal const string Mirror="https://update.elevenunder.dpdns.org/alex-community/";
    static string ReadCredential(){
        if(!UpdateCore.Personal)return null;
        string value=UpdateCore.MirrorCredential;
        if(String.IsNullOrEmpty(value)){
            try{
                string path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AlexPersonal","release-read.dpapi");
                var plain=System.Security.Cryptography.ProtectedData.Unprotect(File.ReadAllBytes(path),null,System.Security.Cryptography.DataProtectionScope.CurrentUser);
                try{value=Encoding.ASCII.GetString(plain);}finally{Array.Clear(plain,0,plain.Length);}
            }catch{return null;}
        }
        return System.Text.RegularExpressions.Regex.IsMatch(value,@"\A[a-f0-9]{64}\z")?value:null;
    }
    readonly string readKey=ReadCredential();
    bool UseMirror {get{return !UpdateCore.Personal||readKey!=null;}}
    readonly HttpClient http;
    internal UpdateClient(HttpMessageHandler handler){
        http=new HttpClient(handler);
        http.DefaultRequestHeaders.UserAgent.ParseAdd("Alex-Community-Desktop/"+UpdateCore.Current);
        http.Timeout=Timeout.InfiniteTimeSpan;
    }
    internal UpdateClient():this(new HttpClientHandler{
        AllowAutoRedirect=false,UseCookies=false,UseDefaultCredentials=false,MaxConnectionsPerServer=Parts
    }){
        ServicePointManager.SecurityProtocol=SecurityProtocolType.SystemDefault;
    }
    public void Dispose(){http.Dispose();}
    internal static string Select(string json,string current){
        var releases=new JavaScriptSerializer{MaxJsonLength=2097152,RecursionLimit=25}.Deserialize<Release[]>(json);
        if(releases==null)throw new InvalidDataException();
        string best=null;
        bool incomplete=false;
        foreach(var release in releases){
            if(release==null||release.draft||String.IsNullOrEmpty(release.tag_name)||release.tag_name[0]!='v')continue;
            string v=release.tag_name.Substring(1);
            if(!UpdateCore.Newer(current,v)||(release.prerelease&&!v.Contains("-rc.")))continue;
            var names=new HashSet<string>(StringComparer.Ordinal);
            if(release.assets!=null)foreach(var a in release.assets)if(a!=null&&a.state=="uploaded")names.Add(a.name);
            if(!names.Contains(UpdateCore.Metadata)||!names.Contains("Alex-Community-"+v+"-win-x64.exe")){
                incomplete=true;continue;
            }
            if(best==null||UpdateCore.Rank(v)>UpdateCore.Rank(best))best=v;
        }
        if(best==null&&incomplete)throw new Notice("新版的 Windows 更新文件还不齐，请稍后重试。");
        return best;
    }
    static string Address(string json,string version,string file){
        if(!UpdateCore.Personal)return Download+version+"/"+file;
        var list=new JavaScriptSerializer{MaxJsonLength=2097152,RecursionLimit=25}.Deserialize<Release[]>(json);
        long id=0;
        foreach(var r in list){
            if(r==null||r.draft||r.tag_name!="v"+version||r.assets==null)continue;
            foreach(var a in r.assets){
                if(a==null||a.name!=file||a.state!="uploaded")continue;
                if(id!=0||a.id<=0)throw new InvalidDataException();
                id=a.id;
            }
        }
        if(id==0)throw new InvalidDataException();
        return AssetApi+id.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }
    HttpRequestMessage Request(Uri uri,int hop){
        var req=new HttpRequestMessage(HttpMethod.Get,uri);
        if(hop==0&&readKey!=null&&uri.AbsoluteUri.StartsWith(Mirror,StringComparison.Ordinal))
            req.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",readKey);
        if(UpdateCore.Personal&&hop==0&&(uri.AbsoluteUri==Api||uri.AbsoluteUri.StartsWith(AssetApi,StringComparison.Ordinal))){
            string credential=UpdateCore.Credential;
            if(String.IsNullOrEmpty(credential)||!System.Text.RegularExpressions.Regex.IsMatch(credential,@"\A[A-Za-z0-9_.-]+\z"))
                throw new Notice("个人版尚未授权读取私有更新包。可在本机设置只读的 ALEX_PERSONAL_GITHUB_TOKEN 后重启。");
            req.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",credential);
            req.Headers.Accept.ParseAdd(uri.AbsoluteUri==Api?"application/vnd.github+json":"application/octet-stream");
        }
        return req;
    }
    // Only split a signed binary at an approved asset host. Neither the
    // release API nor subsequent range requests receive redirected credentials.
    const int Parts=8;
    async Task ReadPart(Uri uri,HttpResponseMessage first,int part,long size,Stream output,
                        Action<int> advance,CancellationTokenSource stop){
        long start=size*part/Parts,end=size*(part+1)/Parts-1;
        var token=stop.Token;
        try{
            using(var request=Request(uri,0)){
                request.Headers.Range=new System.Net.Http.Headers.RangeHeaderValue(start,end);
                using(var reply=first??await http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token)){
                    var range=reply.Content.Headers.ContentRange;
                    if(reply.StatusCode!=HttpStatusCode.PartialContent||range==null||range.Unit!="bytes"||
                       range.From!=start||range.To!=end||range.Length!=size||
                       reply.Content.Headers.ContentLength>end-start+1)throw new InvalidDataException();
                    using(var input=await reply.Content.ReadAsStreamAsync())
                    using(token.Register(()=>input.Dispose())){
                        byte[] buffer=new byte[81920];
                        long offset=start;
                        while(true){
                            token.ThrowIfCancellationRequested();
                            int count=await input.ReadAsync(buffer,0,buffer.Length,token);
                            if(count==0)break;
                            if(offset+count>end+1)throw new InvalidDataException();
                            lock(output){
                                output.Position=offset;
                                output.Write(buffer,0,count);
                                advance(count);
                            }
                            offset+=count;
                        }
                        if(offset!=end+1)throw new InvalidDataException();
                    }
                }
            }
        }catch{stop.Cancel();throw;}
    }
    async Task Fetch(string url,Stream output,long limit,Action<int> progress,CancellationToken token){
        Uri uri=new Uri(url);
        for(int hop=0;hop<5;hop++){
            bool mirror=url.StartsWith(Mirror,StringComparison.Ordinal);
            bool split=(mirror||hop>0)&&output is FileStream&&limit>=8*1024*1024;
            using(var request=Request(uri,hop)){
            if(split)request.Headers.Range=new System.Net.Http.Headers.RangeHeaderValue(0,limit/Parts-1);
            using(var res=await http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token)){
                int code=(int)res.StatusCode;
                if(mirror&&code!=200&&code!=206)throw new HttpRequestException();
                if(code==301||code==302||code==303||code==307||code==308){
                    Uri next;
                    if(url==Api||res.Headers.Location==null||!Uri.TryCreate(uri,res.Headers.Location,out next)||
                       next.Scheme!="https"||!next.IsDefaultPort||next.UserInfo!=""||
                       (next.Host!="release-assets.githubusercontent.com"&&next.Host!="objects.githubusercontent.com"&&next.Host!="github-releases.githubusercontent.com"))
                        throw new InvalidDataException();
                    uri=next;continue;
                }
                if(UpdateCore.Personal&&(code==401||code==403||code==404))throw new Notice("无法访问个人版更新，请检查私有仓库读取权限和请求额度。");
                if(code==404)throw new Notice(url==Api?"暂时找不到公开的更新仓库。正式发布后可在这里检查更新。":"更新文件暂不可用，请稍后重试。");
                if(code==403||code==429)throw new Notice("GitHub 暂时限制了请求，请稍后再试。");
                if(split&&code==206){
                    using(var stop=CancellationTokenSource.CreateLinkedTokenSource(token)){
                        long received=0;
                        int last=-1;
                        Action<int> advance=count=>{
                            received+=count;
                            int pct=(int)(received*100/limit);
                            if(progress!=null&&pct!=last){last=pct;progress(pct);}
                        };
                        var jobs=new Task[Parts];
                        for(int i=0;i<Parts;i++)
                            jobs[i]=ReadPart(uri,i==0?res:null,i,limit,output,advance,stop);
                        try{await Task.WhenAll(jobs);}
                        finally{token.ThrowIfCancellationRequested();}
                        if(received!=limit)throw new InvalidDataException();
                    }
                    return;
                }
                // A host ignoring Range returns the complete file as HTTP 200.
                if(code!=200)throw new HttpRequestException();
                if(res.Content.Headers.ContentLength>limit)throw new InvalidDataException();
                using(var input=await res.Content.ReadAsStreamAsync())
                using(token.Register(()=>input.Dispose())){
                    byte[] block=new byte[81920];
                    int prior=-1;
                    while(true){
                        token.ThrowIfCancellationRequested();
                        int n=await input.ReadAsync(block,0,block.Length,token);
                        if(n==0)break;
                        if(output.Length+n>limit)throw new InvalidDataException();
                        output.Write(block,0,n);
                        int percent=(int)(output.Length*100/limit);
                        if(progress!=null&&percent!=prior){progress(percent);prior=percent;}
                    }
                }
                return;
            }
            }
        }
        throw new InvalidDataException();
    }
    async Task<string> Text(string url,int limit,CancellationToken token){
        using(var bytes=new MemoryStream()){
            await Fetch(url,bytes,limit,null,token);
            return new UTF8Encoding(false,true).GetString(bytes.ToArray());
        }
    }
    internal async Task<ReleaseInfo> Check(CancellationToken token){
        Exception failure;
        using(var stop=CancellationTokenSource.CreateLinkedTokenSource(token)){
            if(UseMirror)stop.CancelAfter(9000);
            try{return await GitCheck(stop.Token);}
            catch(InvalidDataException){throw;}
            catch(Exception error){
                token.ThrowIfCancellationRequested();
                if(!UseMirror||!Connectivity(error,stop))throw;
                failure=error;
            }
        }
        try{
            var channel=UpdateCore.Current.Contains("-rc.")?"latest.json":"stable.json";
            var signed=UpdateCore.Verify(await Text(Mirror+channel,UpdateCore.MaxManifest,token));
            if(UpdateCore.Newer(UpdateCore.Current,signed.version))return signed;
            if(signed.version==UpdateCore.Current)return null;
        }catch(HttpRequestException){
            if(failure is Notice)throw failure;
            throw;
        }
        throw failure;
    }
    static bool Connectivity(Exception e,CancellationTokenSource stop){
        return e is HttpRequestException||e is IOException||e is Notice||e is OperationCanceledException||stop.IsCancellationRequested;
    }
    async Task<ReleaseInfo> GitCheck(CancellationToken token){
        string list=await Text(Api,2097152,token);
        string v=Select(list,UpdateCore.Current);
        if(v==null){
            var rows=new JavaScriptSerializer{MaxJsonLength=2097152}.Deserialize<Release[]>(list);
            if(!Array.Exists(rows,r=>r!=null&&!r.draft&&r.assets!=null&&Array.Exists(r.assets,a=>a!=null&&a.name==UpdateCore.Metadata&&a.state=="uploaded")))
                throw new Notice("仓库暂未发布带签名的更新包。推送源码后还需发布 Release。");
            return null;
        }
        var item=UpdateCore.Verify(await Text(Address(list,v,UpdateCore.Metadata),UpdateCore.MaxManifest,token));
        if(item.version!=v)throw new InvalidDataException();
        return item;
    }
    internal static bool Cached(string root,ReleaseInfo item){
        try{
            UpdateCore.CheckBinary(UpdateCore.Binary(root,item),item);
            return true;
        }catch{return false;}
    }
    internal async Task Stage(string root,ReleaseInfo item,Action<int> progress,CancellationToken token){
        item=UpdateCore.Verify(item.Envelope);
        if(!UpdateCore.Newer(UpdateCore.Current,item.version))throw new InvalidDataException();
        string target=UpdateCore.Binary(root,item);
        string temp=target+"."+Guid.NewGuid().ToString("N")+".part";
        try{
            if(!Cached(root,item)){
                using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                    bool fallback=false;
                    using(var stop=CancellationTokenSource.CreateLinkedTokenSource(token)){
                        if(UseMirror)stop.CancelAfter(20000);
                        try{
                            string list=UpdateCore.Personal?await Text(Api,2097152,stop.Token):null;
                            await Fetch(Address(list,item.version,item.FileName),file,item.size,p=>{
                                if(UseMirror)stop.CancelAfter(30000);
                                if(progress!=null)progress(p);
                            },stop.Token);
                        }catch(InvalidDataException){throw;}
                         catch(Exception error){
                            token.ThrowIfCancellationRequested();
                            if(!UseMirror||!Connectivity(error,stop))throw;
                            file.SetLength(0);file.Position=0;
                            fallback=true;
                        }
                    }
                    if(fallback)await Fetch(Mirror+"v"+item.version+"/"+item.FileName,file,item.size,progress,token);
                    token.ThrowIfCancellationRequested();
                    file.Position=0;
                    UpdateCore.CheckFile(file,item);
                }
                UpdateCore.CheckBinary(temp,item);
                if(File.Exists(target))File.Replace(temp,target,null);
                else File.Move(temp,target);
            }
            token.ThrowIfCancellationRequested();
            UpdateCore.Write(root,"staged.json",item);
        }finally{if(File.Exists(temp))File.Delete(temp);}
    }
}
