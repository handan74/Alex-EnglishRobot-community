import {profileRequest} from "./profile-page.js";

import {Agent,request as httpsRequest} from "node:https";
import {lookup} from "node:dns";
import {isIP,BlockList} from "node:net";
import {createHash,randomBytes} from "node:crypto";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {info,openStore,privateFile} from "./selfhost.js";

const hash=value=>createHash("sha256").update(value).digest("hex");
const blocked=new BlockList();
for(const [base,bits] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],
  ["172.16.0.0",12],["192.0.0.0",24],["192.168.0.0",16],["198.18.0.0",15],["224.0.0.0",3]])blocked.addSubnet(base,bits);
export function safeOrigin(value){
  try{
    const url=new URL(value);
    return !url.port&&url.origin===value&&url.protocol==="https:"&&!isIP(url.hostname)&&
      /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname);
  }catch{return false}
}
// Reuse verified TLS connections. Only this module can use this bounded agent.
const settingsAgent=new Agent({keepAlive:true,maxSockets:4,maxFreeSockets:2,timeout:45000});
const routes=/^\/api\/(read|login|logout|save|delete|manage|word-file|backup-part)$/;
const limit=path=>path==="/api/word-file"?5600000:path==="/api/backup-part"?800000:8192;

// Use the verified production binding only. No remote HTML, redirects, proxy,
// local addresses, Wrangler credentials or browser-supplied forwarding headers.
export function cloudApi(origin,path,body,cookie){
  if(!safeOrigin(origin)||!routes.test(path)||Buffer.byteLength(body)>limit(path))throw Error("Invalid settings target");
  const headers={Origin:origin,"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)};
  if(cookie)headers.Cookie=cookie;
  return new Promise((resolve,reject)=>{
    const req=httpsRequest(origin+path,{method:"POST",headers,agent:settingsAgent,family:4,signal:AbortSignal.timeout(45000),
      lookup(host,opts,done){
        lookup(host,{family:4},(err,address)=>{
          if(err||!address||blocked.check(address))return done(Error("Invalid address"));
          done(null,address,4);
        });
      }},res=>{
        const chunks=[];
        let size=0;
        res.on("error",reject);
        res.on("data",chunk=>{
          size+=chunk.length;
          if(size>16000000)res.destroy(Error("Response too large"));
          else chunks.push(chunk);
        });
        res.on("end",()=>{
          try{
            if(!/^application\/json\b/i.test(res.headers["content-type"]||""))throw Error("Expected JSON");
            const value=JSON.parse(Buffer.concat(chunks).toString());
            const session=res.headers["set-cookie"]?.find(s=>/^__Host-alex=[0-9a-f]{64};/.test(s));
            resolve(Response.json(value,{status:res.statusCode,headers:session?{"Set-Cookie":session}:{}}));
          }catch{reject(Error("Invalid settings response"))}
        });
      });
    req.on("error",reject);
    req.end(body);
  });
}

// Keep the durable credential out of browser storage and the chat history.
// On Windows, seal it for the signed-in OS user before writing to disk.
function windowsSecret(value,save){
  const script=[
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$s=[Console]::In.ReadToEnd()",
    save?"$inputBytes=[Text.Encoding]::UTF8.GetBytes($s)":"$inputBytes=[Convert]::FromBase64String($s)",
    "$result=[Security.Cryptography.ProtectedData]::"+(save?"Protect":"Unprotect")+"($inputBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    save?"[Console]::Write([Convert]::ToBase64String($result))":"[Console]::Write([Text.Encoding]::UTF8.GetString($result))"
  ].join("\n");
  return execFileSync(join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),
    ["-NoProfile","-NonInteractive","-Command",script],{input:value,encoding:"utf8",windowsHide:true,stdio:["pipe","pipe","ignore"]});
}
async function deviceStore(runtime,key,write){
  if(!runtime.db&&!write&&!info(join(runtime.dir,"desktop","private.sqlite")))return;
  const store=runtime.db||openStore(privateFile(runtime.dir,true,"desktop"));
  const seal=process.platform==="win32"&&(!runtime.db||runtime.persist);
  try{
    if(write){
      if(!write.secret)return await store.delete("console:trusted");
      return await store.put("console:trusted",seal?{...write,secret:windowsSecret(write.secret,true)}:write);
    }
    const prior=await store.get("console:trusted");
    if(prior?.key!==key)return;
    return seal?{...prior,secret:windowsSecret(prior.secret,false)}:prior;
  }finally{if(!runtime.db)store.close()}
}

const fail=reason=>{throw Object.assign(Error("Settings unavailable"),{reason})};
export async function desktopAccess(runtime,data){
  const {op}=data;
  if(op==="cancel"){
    if(runtime.approval?.id===data.request)runtime.approval=null;
    return {};
  }
  const cloud=!runtime.db&&runtime.cloud.summary();
  if(!cloud&&!runtime.running)fail("missing");
  if(!cloud&&!runtime.values.wx&&!await runtime.chat.profiles.qqAccess(runtime.db))fail("unpaired");
  if(runtime.remote&&!/^[a-f0-9]{64}$/.test(data.browser))fail("deviceExpired");
  const key=hash(JSON.stringify([cloud?cloud.target:runtime.values.instance,runtime.remote?data.browser:""]));
  let saved;
  if(op==="resume"){
    saved=await deviceStore(runtime,key);
    if(!saved)return {};
  }
  if(cloud&&["resume","prepare"].includes(op)){
    runtime.settingsSession=null;
    const target=await runtime.cloud.settingsTarget();
    if(!target.origin)fail("noSettings");
    if(!safeOrigin(target.origin))fail("cloudChanged");
    runtime.settingsSession={...target,expires:Date.now()+30*60000};
  }
  const link=runtime.settingsConnection();
  if(cloud&&!link)fail("deviceExpired");
  const origin=link?.origin||internalOrigin;
  if(op==="prepare")return {origin:link?.origin,upgrade:link?.upgrade};
  if(link?.upgrade)fail("deviceUpgrade");
  if(op==="start"){
    const secret=Math.floor(Date.now()/1000).toString(16)+randomBytes(32).toString("hex");
    const id=crypto.randomUUID();
    runtime.approval={secret,id,key,origin,until:Date.now()+120000};
    return {id,code:secret.slice(0,8)+hash("Alex device "+secret).slice(0,32)};
  }
  const pending=runtime.approval;
  if(!saved&&(op!=="poll"||!pending?.secret||pending.id!==data.request||pending.until<=Date.now()||pending.key!==key||pending.origin!==origin))fail("deviceExpired");
  if(saved&&saved.origin!==origin)return {};
  const device=saved?saved.secret:pending.secret;
  const body=JSON.stringify({device});
  const reply=cloud?await cloudApi(origin,"/api/login",body):
    await runtime.chat.fetch(new Request("https://internal/login",{method:"POST",body}));
  if(reply.status===401){
    if(saved)await deviceStore(runtime,key,{});
    return {};
  }
  const session=reply.headers.get("set-cookie")?.match(/^__Host-alex=([0-9a-f]{64});/)?.[1];
  if(!reply.ok||!session)fail("deviceExpired");
  if(!saved){
    if(runtime.approval!==pending||pending.until<=Date.now())fail("deviceExpired");
    runtime.approval=null;
    await deviceStore(runtime,key,{key,origin,secret:device});
  }
  if(link)link.expires=Date.now()+30*60000;
  return {session};
}

// This origin is only used inside the Request adapter. No DNS or external requests.
export const internalOrigin="https://local.invalid";

export function setupPages(chat){
  const profiles=chat.profiles;
  const issue=profiles.issue.bind(profiles);
  profiles.issue=async access=>{
    const message=await issue(access);
    return "Paste this one-time ticket into Daily management in your Alex console within 5 minutes. Don't share it.\n"+message.split("#").at(-1);
  };
}

// A browser cookie on 127.0.0.1 would be sent to unrelated local services.
// Keep authorization in the tab, with no tokens in the path, query or cookies.
export async function privatePage(req,res,chat,authorized,link,schedule=fn=>fn()){
  const post=req.method==="POST";
  if(!post && (req.method!=="GET"||!["/history","/profile","/profile/edit"].includes(req.url)))return false;
  if(post && (!authorized||(!chat&&!link)||!routes.test(req.url)||req.headers["content-type"]!=="application/json"))return false;
  const target=chat;

  const headers={"Content-Type":"application/json",Origin:internalOrigin};
  if(post){
    const token=req.headers["x-private"];
    if(typeof token==="string"&&/^[a-f0-9]{64}$/.test(token))headers.Cookie="__Host-alex="+token;
    headers["Content-Length"]=req.headers["content-length"]||"0";
  }
  let bodyBytes;
  if(post){
    const chunks=[];
    let size=0;
    for await(const chunk of req){
      if((size+=chunk.length)>limit(req.url)){res.writeHead(413);res.end();return true}
      chunks.push(chunk);
    }
    if(req.aborted||res.destroyed)return true;
    bodyBytes=Buffer.concat(chunks);
    let readOnly=req.url==="/api/read";
    if(link&&req.url==="/api/manage"){
      try{readOnly=["summary","operations","list","calendar","spaces","companion","channels"].includes(JSON.parse(bodyBytes)?.op)}
      catch{res.writeHead(400);res.end();return true}
    }
    return schedule(serve,readOnly);
  }
  return serve();

  async function serve(){
    if(post&&link){
      const response=await cloudApi(link.origin,req.url,bodyBytes,headers.Cookie);
      if(res.destroyed)return true;
      const token=response.headers.get("set-cookie")?.match(/^__Host-alex=([a-f0-9]{64});/);
      if(token){
        res.setHeader("X-Private",token[1]);
        link.expires=Date.now()+30*60000;
      }
      res.writeHead(response.status,{"Content-Type":"application/json"});
      res.end(await response.text());
      return true;
    }
    const request=new Request(internalOrigin+req.url,{method:req.method,headers,...(post?{body:bodyBytes}:{})});
    const response=await profileRequest(request,{PROFILE_ORIGIN:internalOrigin,BINDING_ID:true,OWNER:true,
      CHAT:{idFromName:()=>0,get:()=>({fetch:(url,init)=>target.fetch(new Request(url,init))})}},true);
    for(const [k,v] of response.headers)if(!["set-cookie","strict-transport-security","content-length"].includes(k))res.setHeader(k,v);
    const token=response.headers.get("set-cookie")?.match(/^__Host-alex=([a-f0-9]{64})/);
    if(token)res.setHeader("X-Private",token[1]);
    res.statusCode=response.status;
    let body=await response.text();
    if(!post){
      res.setHeader("X-Frame-Options","SAMEORIGIN");
      res.setHeader("Content-Security-Policy",response.headers.get("content-security-policy").replace("frame-ancestors 'none'","frame-ancestors 'self'"));
      const bridge='const localFetch=(path,opts)=>fetch(path,{...opts,headers:{...opts.headers,"X-Admin":sessionStorage.admin||"","X-Private":sessionStorage.privateToken||""}});';
      const storage=link?"Cloudflare 私有数据库":chat?.env.ALEX_STORAGE||"当前运行环境";
      body=body.replace("Cloudflare 私有数据库，直到你主动删除",storage)
        .replace("资料将存入 Cloudflare","资料将存入"+storage)
        .replace("可能增加云端存储费用","使用"+storage)
        .replace("传回自己的 Worker","传回"+storage)
        .replace("微信和 QQ 共用记录，保留到你删除","记录保存在"+storage)
        .replaceAll('fetch("/api/', 'localFetch("/api/').replace(/<script nonce="[^"]+">/,tag=>tag+bridge)
        .replace('<div id="access">','<div id="access" hidden>')
        .replace("已保存。仅微信可用。","已保存到当前空间。")
        .replace("← 返回聊天记录","返回机器人设置")
        .replace("function lock() {",'function lock() { if(window.parent!==window){parent.postMessage("alex-lock",location.origin);return}')
        .replace('location.replace("/profile")','location.replace("/")')
        .replace('<div id="login">','<div id="login"><a href="/">返回日常管理</a>')
        .replace('点开 Alex 发来的链接即可登录。链接','返回日常管理验证身份。一次性凭证');
    }
    res.end(body);
    return true;
  }
}
