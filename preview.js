// Local model client. No personal deployment, accounts or environment files are loaded.
import {createServer} from "node:http";
import {createServer as localLock} from "node:net";
import {createHash,randomBytes} from "node:crypto";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {terminalPairing,throughTunnel} from "./handoff.js";
import {localTunnel} from "./tunnel.js";
import {fileURLToPath} from "node:url";
import {readFile,writeFile,mkdir,lstat,rename,unlink} from "node:fs/promises";
import {join} from "node:path";
import {EnglishChat, generate} from "./worker.js";
import {makeConfig,validateOptions,options,modelEndpoint} from "./config.js";
import {englishFallback,hasNonLatinText} from "./language.js";
import {listModels} from "./models.js";
import {portrait} from "./assets/card-art.js";
import {themeHead,appearancePicker} from "./theme.js";
import {copyControls} from "./copy-controls.js";
import {updatePair} from "./paired-update.js";
import {personal,version,releaseNotes} from "./release-info.js";
import {latest,stage,active,commit,loadConsole} from "./source-update.js";

export const styles=[
  [options.style,"温暖随和","像老朋友，自然地接住话题"],
  ["witty, lighthearted and kind","轻松幽默","偶尔开个玩笑，语气轻快"],
  ["direct, honest and concise","坦率简洁","直接说想法，少些铺垫"]
];
export const levels=[[options.level,"自适应"],["simple everyday English, A2","基础"],["conversational English, B1-B2","日常"],["idiomatic English, C1","进阶"]];

function provider(data,requireModel){
  const API_BASE=modelEndpoint(data.base);
  const API_KEY=data.key;
  const MODEL=data.model;
  if(typeof API_KEY!=="string"||!/^\S{1,2048}$/.test(API_KEY)||API_BASE.length>512||
     (requireModel && (typeof MODEL!=="string"||!/^\S{1,160}$/.test(MODEL))))throw Error("Invalid provider");
  return {API_BASE,API_KEY,MODEL};
}
function settings(input){
  const clean=validateOptions(input);
  const {nickname,style,level}=clean;
  if(!styles.some(s=>s[0]===style)||!levels.some(s=>s[0]===level)||
     Object.keys(input).some(k=>!["nickname","style","level"].includes(k)))throw Error("Unknown choice");
  return {nickname,style,level};
}
async function connect(choice,model){
  const env={...makeConfig(settings(choice)).vars,...model,BINDING_ID:"preview",OWNER:"preview",ALEX_HOST:"preview"};
  const greeting=await generate(env,[],"Hi");
  const db=new Map();
  const storage={get:async k=>structuredClone(db.get(k)),put:async(k,v)=>db.set(k,structuredClone(v)),
    delete:async k=>db.delete(k),transaction:async task=>task(storage),setAlarm:async()=>{}};
  const chat=new EnglishChat({storage},env);
  chat.receive=async()=>{};
  await chat.alarm();
  let busy=false;
  const send=async (text,choice)=>{
    if(busy||typeof text!=="string"||!text.trim()||text.length>500)throw Error("Invalid input");
    busy=true;
    try{
      const values=settings(choice);
      Object.assign(env,makeConfig(values).vars);
      const replies=[];
      chat.send=async(_,line)=>{replies.push({text:line});return crypto.randomUUID()};
      chat.upload=async(_,bytes)=>({image:"data:image/"+(bytes[0]===255?"jpeg":"png")+";base64,"+bytes.toString("base64")});
      chat.sendItem=async(_,item)=>{replies.push({image:item.image});return crypto.randomUUID()};
      const state=await storage.get("state");
      const profile=await chat.prepareProfile(state);
      await chat.processMessage(state,{text},crypto.randomUUID(),{},profile);
      return {replies,paused:state.paused};
    }finally{busy=false}
  };
  return {greeting:hasNonLatinText(greeting)?englishFallback:greeting,send};
}

// Only write the three public choices. Refuse existing deployments and advanced configurations.
async function preferences(root,values){
  const dir=join(root,".alex-local"), file=join(dir,"settings.json");
  const exists=async p=>lstat(p).catch(e=>{if(e.code!=="ENOENT")throw e});
  const parent=await exists(dir);
  if(parent&&!parent.isDirectory())throw Error("Unexpected location");
  if(await exists(join(dir,"target.json")))throw Error("Existing installation");
  const existing=await exists(file);
  let previous={};
  if(existing){
    if(!existing.isFile()||existing.size>2048)throw Error("Existing settings");
    previous=settings(JSON.parse(await readFile(file,"utf8")));
  }
  if(!values)return previous;
  const selected=settings(values);
  await mkdir(dir,{recursive:true});
  const tmp=join(dir,"preview-"+crypto.randomUUID()+".json");
  try{
    await writeFile(tmp,JSON.stringify(selected,null,2)+"\n",{flag:"wx",mode:0o600});
    await rename(tmp,file);
  }finally{await unlink(tmp).catch(()=>{})}
  return selected;
}

import {robotSpaces} from "./bots.js";
import {privatePage,desktopAccess} from "./private.js";

export async function start(root=fileURLToPath(new URL(".",import.meta.url)),{port=0,remote=false,resume=false,channel,terminal,tunnelPort,sshOptions,switchVersion,code=root}={}){
  const tunnel=remote?null:localTunnel(sshOptions);
  const spaces=robotSpaces(root,remote,code);
  let continuation,offered,checking,preparing=false,retired=false,maintaining=false;
  let ticket,expires,admin,pairedChannel;
  const issue=target=>{
    pairedChannel=target;
    ticket=randomBytes(32).toString("hex");
    expires=Date.now()+(target?30000:10*60000);
    return ticket;
  };
  const pair=updatePair(tunnelPort);
  const pairing=terminalPairing(terminal,issue,remote&&switchVersion?pair.issue:undefined);
  const authorize=()=>{
    pairing.clear();
    return origin+"/#"+issue();
  };
  const panel=await readFile(new URL("chatgpt-ui.js",import.meta.url),"utf8")+"\n"+await readFile(new URL("panel.js",import.meta.url),"utf8");
  const nonce=randomBytes(24).toString("hex");
  const html=(await readFile(new URL("preview.html",import.meta.url),"utf8"))
    .replace("@@copy@@",()=>copyControls(nonce))
    .replace("@@client@@",await readFile(new URL("client.js",import.meta.url),"utf8").then(code=>()=>code+"\n"+panel))
    .replace("@@theme@@",()=>themeHead(nonce)).replace("@@appearance@@",()=>appearancePicker)
    .replaceAll("@@portrait@@",portrait).replaceAll("@@nonce@@",nonce);
  const sessions=new Map(), ttl=30*60000;
  function discard(id){
    const {runtime}=spaces.current;
    if(runtime.checks.snapshot?.trial===id)runtime.checks.clear();
    clearTimeout(sessions.get(id)?.timer);
    sessions.delete(id);
  }
  function refresh(id,session){
    clearTimeout(session.timer);
    session.timer=setTimeout(()=>discard(id),ttl);
    session.timer.unref();
  }
  let origin;
  const server=createServer(async(req,res)=>{
    const space=spaces.current,{plans,runtime}=space;
    const selected=data=>data?.kind==="chatgpt"?plans.bind(plans.select(data)):provider(data,true);
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; img-src data:; media-src data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const out=(status,body)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body))};
    if(retired||"http://"+req.headers.host!==origin)return out(403,{});
    if(maintaining)return out(409,{reason:"updateBusy"});
    if(req.method==="GET"&&req.url.startsWith("/auth/callback?")){
      const ok=await plans.callback(new URL(req.url,origin).searchParams).catch(()=>false);
      res.writeHead(303,{Location:ok?"/auth/done":"/auth/failed"});res.end();return;
    }
    if(req.method==="GET"&&["/auth/done","/auth/failed"].includes(req.url)){
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
      res.end('<!doctype html><html lang="zh"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Alex · ChatGPT</title><style nonce="'+nonce+'">body{color-scheme:light dark;background:Canvas;color:CanvasText;font:16px/1.7 system-ui;text-align:center;padding:16vh 20px}</style><h2>'+
        (req.url==="/auth/done"?"已完成 ChatGPT 登录":"未完成 ChatGPT 登录")+'</h2><p>请关闭此标签页，返回 Alex 查看授权状态。</p></html>');return;
    }
    if(req.method==="GET"&&req.url==="/"){
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});return res.end(html);
    }
    const authorized=!!admin&&req.headers["x-admin"]===admin;
    if(["/profile","/profile/edit","/history"].includes(req.url)||req.url.startsWith("/api/")){
      if(req.method==="POST"&&req.headers.origin!==origin)return out(403,{});
      try{
        const valid=()=>!retired&&!maintaining&&space===spaces.current&&authorized&&req.headers["x-admin"]===admin;
        const chat=runtime.chat,link=runtime.settingsConnection();
        if(await privatePage(req,res,chat,valid(),link,(task,readOnly)=>{
          const run=()=>{
            if(!valid()||req.aborted||res.destroyed)return false;
            if(link?link!==runtime.settingsConnection():chat!==runtime.chat)return false;
            return task();
          };
          return link&&readOnly?run():runtime.exclusive(run);
        }))return;
        return out(403,{});
      }catch{if(!res.destroyed&&!res.headersSent)return out(503,{});res.destroy();return}
    }
    const paired=req.url==="/paired-update"&&remote&&!!switchVersion&&req.headers.origin===undefined&&req.headers["x-alex-tunnel"]==="1";
    const viaTunnel=remote&&req.url==="/terminal-pair"&&req.headers.origin===undefined&&req.headers["x-alex-tunnel"]==="1";
    if(req.url==="/paired-update"&&!paired)return out(403,{});
    if((req.url==="/terminal-pair"&&!viaTunnel)||(["/tunnel","/ssh"].includes(req.url)&&remote))return out(403,{});
    if(req.method!=="POST"||(!paired&&!viaTunnel&&(req.headers.origin!==origin||req.headers["x-preview"]!==nonce))||
       req.headers["content-type"]!=="application/json")return out(403,{});
    try{
      let body="";
      req.setEncoding("utf8");
      for await(const chunk of req){body+=chunk;if(body.length>(req.url==="/control"?24576:4096))return out(413,{})}
      const data=JSON.parse(body);
      if(maintaining)return out(409,{reason:"updateBusy"});
      if(space!==spaces.current)return out(403,{reason:"admin"});
      if(viaTunnel)return out(200,pairing.receive(data));
      if(req.url==="/authorize"){
        if(!ticket||data.ticket!==ticket||Date.now()>=expires)return out(403,{});
        ticket=null;
        spaces.invalidate();
        runtime.settingsSession=runtime.approval=null;
        admin=randomBytes(32).toString("hex");
        pairing.clear();
        return out(200,{admin,pairedChannel});
      }
      if(paired){
        if(!pair.authorized(data.key)||data.personal!==personal||!["check","install"].includes(data.op))return out(403,{reason:"serverMismatch"});
        if(runtime.values&&!runtime.persist)return out(409,{reason:"releaseTemporary"});
        if((await runtime.status()).cloud)return out(409,{reason:"serverMismatch"});
        if(data.op==="install")data.consent=true;
      }else if(!authorized||req.headers["x-admin"]!==admin)return out(403,{reason:"admin"});
      if(req.url==="/bots"){
        if(data.op==="list")return out(200,{current:space.id,bots:spaces.list()});
        if(preparing||runtime.cloud.tools.busy||runtime.job)return out(409,{reason:"updateBusy"});
        if(["previewLife","confirmLife"].includes(data.op)){
          maintaining=true;
          try{
            return await runtime.exclusive(async()=>{
              const valid=()=>!retired&&!preparing&&space===spaces.current&&req.headers["x-admin"]===admin;
              const result=await spaces.manage(data,valid);
              if(result.reset){
                for(const id of sessions.keys())discard(id);
                ticket=null;
                admin=randomBytes(32).toString("hex");
                return out(200,{admin});
              }
              return out(200,result);
            });
          }finally{maintaining=false}
        }
        return await runtime.exclusive(()=>{
          if(space!==spaces.current||req.headers["x-admin"]!==admin)return out(403,{reason:"admin"});
          if(preparing||runtime.cloud.tools.busy||runtime.job)return out(409,{reason:"updateBusy"});
          if(data.op==="rename"){
            spaces.rename(data);
            return out(200,{current:space.id,bots:spaces.list()});
          }
          spaces.select(data);
          for(const id of sessions.keys())discard(id);
          admin=randomBytes(32).toString("hex");
          return out(200,{admin});
        });
      }
      if(req.url==="/server-update"&&!remote){
        if(data.op==="disconnect"){pair.clear();tunnel.stop();return out(200,{})}
        return out(200,await pair.execute(data));
      }
      if((paired||req.url==="/updates")&&switchVersion){
        if(preparing)return out(409,{reason:"updateBusy"});
        // A read-only release check must never block setup, SSH or chat controls.
        if(data.op==="check"){
          if(!checking){
            offered=null;
            checking=latest(version,AbortSignal.timeout(25000)).finally(()=>{checking=null});
          }
          try{
            offered=await checking;
            if(paired)return out(200,{personal,current:version,version:offered?.info.version});
            return out(200,{current:version,version:offered?.info.version,notes:offered?.info.notes,size:offered?.info.sourceSize});
          }catch(e){return out(400,{reason:e.reason||"releaseNetwork"})}
        }
        if(checking)return out(409,{reason:"updateBusy"});
        preparing=true;
        try{
          if(data.op!=="install"||!offered||data.confirm!==offered.info.version||data.consent!==true)return out(400,{reason:"releaseInvalid"});
          if(spaces.background)return out(409,{reason:"otherRunning"});
          if(runtime.values&&!runtime.persist)return out(400,{reason:"releaseTemporary"});
          if(runtime.cloud.tools.busy||runtime.job)return out(409,{reason:"updateBusy"});
          const next=await stage(root,offered,AbortSignal.timeout(90000));
          if((paired?!pair.authorized(data.key):req.headers["x-admin"]!==admin)||res.destroyed)throw Error("Expired request");
          offered=null;
          res.setHeader("Connection","close");
          const result=await switchVersion(next,paired?null:data.plan);
          if(paired){
            if(result.rollback||result.current!==data.confirm)return out(409,{reason:"releaseInstall"});
            return out(200,{personal,current:result.current});
          }
          return out(200,result);
        }catch(e){return out(400,{reason:e.reason||"releaseNetwork"})}
        finally{preparing=false}
      }
      if(preparing&&["/control","/save","/chatgpt","/ssh","/tunnel"].includes(req.url)&&data.op!=="status")return out(409,{reason:"updateBusy"});
      if(req.url==="/ssh"){
        const reply=await tunnel.action(data);
        return out(reply.reason?400:200,reply);
      }
      if(req.url==="/tunnel"&&!remote){
        const reply=await throughTunnel(data,tunnelPort);
        if(reply.ticket){
          tunnel.keep(data.id);
          if(reply.updateKey){
            pair.accept(reply.updateKey);
            if(reply.channel==="update")return out(200,{updateConnected:true});
          }
          return out(200,{ticket:reply.ticket});
        }
        return out(reply.reason?400:200,reply);
      }
      const {id,choice,text,credentials}=data;
      if(req.url==="/chatgpt")return out(200,await plans.action(data,origin));
      if(req.url==="/desktop"){
        try{
          const value=await runtime.exclusive(async()=>{
            if(req.headers["x-admin"]!==admin)throw Error("Expired");
            return desktopAccess(runtime,data);
          });
          if(req.headers["x-admin"]!==admin)return out(403,{});
          return out(200,value);
        }
        catch(e){return out(400,{reason:e.reason||"settingsUnavailable"})}
      }
      if(req.url==="/control"){
        try{
          const result=await runtime.execute(data,provider,settings,()=>sessions.get(data.id)?.model);
          if(data.op==="status"){
            result.background=spaces.background;
            if(result.cloud||result.saved)spaces.remember(space);
          }
          if(data.op==="cloudLink"||data.op==="cloudDeploy"||result?.active&&result.persist)spaces.remember(space);
          return out(200,result);
        }
        catch(e){if(e.reason)return out(400,{reason:e.reason});throw e}
      }
      if(req.url==="/init"){
        let saved,locked=false;
        try{saved=await preferences(space.dir)}catch{locked=true}
        const plan=continuation;continuation=null;
        const bots=spaces.list();
        return out(200,{bot:space.id,botLabel:bots.find(b=>b.id===space.id)?.label,multiple:bots.length>1,plan,styles,levels,saved,locked,remote,channel,version,releaseNotes,canReturn:remote&&pair.active()&&!!pairedChannel,pairedServer:!remote&&pair.active(),sourceUpdates:!!switchVersion});
      }
      if(req.url==="/save"){
        try{return out(200,await preferences(space.dir,settings(choice)))}catch{return out(409,{})}
      }
      if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return out(400,{});
      if(req.url==="/reset"){discard(id);return out(200,{})}
      if(req.url==="/probe"){
        if(data.consent!==true)return out(400,{reason:"probeConsent"});
        const checkList=credentials?.model==="";
        let model;
        try{model=checkList?provider(credentials,false):selected(credentials)}catch(e){if(e.reason)throw e;return out(400,{reason:"probeFields"})}
        const started=performance.now();
        try{
          if(checkList){
            const response=await fetch(model.API_BASE+"/models",{
              headers:{Authorization:"Bearer "+model.API_KEY},
              redirect:"manual",signal:AbortSignal.timeout(12000)
            });
            if(!response.ok){
              await response.body?.cancel();
              if([401,403,429].includes(response.status))return out(400,{status:String(response.status)});
              return out(400,{reason:response.status>=500?"probeServer":"probeList"});
            }
            const body=await response.json().catch(e=>{if(e.name==="TimeoutError")throw e;return null});
            if(!Array.isArray(body?.data))return out(400,{reason:"probeList"});
            return out(200,{list:true,elapsedMs:Math.max(1,Math.round(performance.now()-started))});
          }
          // Same chat request as setup, without any stored profile, history or trial session.
          await generate(model,[],"Hi");
          return out(200,{elapsedMs:Math.max(1,Math.round(performance.now()-started))});
        }catch(e){
          if(e.reason)throw e;
          if([401,403,404,429].includes(e.status))return out(400,{status:String(e.status)});
          const reason=e.name==="TimeoutError"?(checkList?"listTimeout":"probeTimeout"):
            e.status>=500?"probeServer":e.status?"probeRejected":
            e instanceof TypeError&&e.message==="fetch failed"?"probeNetwork":"probeResponse";
          return out(400,{reason});
        }
      }
      if(req.url==="/models"){
        const {API_BASE,API_KEY}=provider(credentials,false);
        return out(200,{names:(await listModels(API_BASE,API_KEY)).slice(0,500)});
      }
      if(req.url==="/connect"){
        discard(id);
        if(sessions.size>=16)return out(429,{});
        const current={};
        sessions.set(id,current);
        try{
          const model=selected(credentials);
          const {send,greeting}=await connect(choice,model);
          if(sessions.get(id)!==current)return out(409,{});
          current.model=model;
          current.send=send;
          refresh(id,current);
          return out(200,{greeting});
        }catch(e){if(sessions.get(id)===current)discard(id);throw e}
      }
      if(req.url!=="/message")return out(404,{});
      const current=sessions.get(id);
      if(!current?.send)return out(410,{});
      refresh(id,current);
      return out(200,await current.send(text,choice));
    }catch(e){
      if(e.reason)return out(400,{reason:e.reason});
      const status=/HTTP (401|403|404|429)\b/.exec(e.message)?.[1];
      return out(400,{status:status||"failed"});
    }
  });
  await new Promise((done,fail)=>server.once("error",error=>{
    if(error.code==="EADDRINUSE")console.error("Alex · Port "+port+" on 127.0.0.1 is busy. Check for a running server or SSH tunnel. No service was stopped.");
    fail(error);
  }).listen(port,"127.0.0.1",done));
  origin="http://127.0.0.1:"+server.address().port;
  if(resume&&spaces.current.runtime.saved()){
    try{await spaces.current.runtime.resume(true)}
    catch(e){server.close();throw e}
  }
  server.on("close",()=>{
    tunnel?.stop();
    if(retired)return;
    spaces.close();
  });
  async function retire(){
    retired=true;
    server.close();
    tunnel?.stop();
    await spaces.close();
  }
  return {server,origin,authorize,get runtime(){return spaces.current.runtime},confirm:pairing.confirm,retire,version,hasPair:pair.active,continueUpdate:plan=>{continuation=plan},detach:()=>{pair.clear();tunnel?.stop()}};
}
// Keep the original data root and listening port across signed code switches.
export async function managed(root,options){
  let current,entry=start,code=root;
  const listen=async(fn,dir,resume,port)=>{
    process.chdir(dir);
    return fn(root,{...options,code:dir,resume,port,switchVersion});
  };
  async function switchVersion(next,plan){
    const launch=await loadConsole(next.dir);
    const port=current.server.address().port;
    const resume=!!current.runtime.running;
    if(current.runtime.values&&!current.runtime.persist)throw Object.assign(Error(),{reason:"releaseTemporary"});
    await current.retire();
    let candidate,rollback=false;
    try{
      candidate=await listen(launch,next.dir,resume,port);
      await commit(root,next.dir);
      if(plan)candidate.continueUpdate(plan);
      current=candidate;entry=launch;code=next.dir;
    }catch{
      await candidate?.retire();
      current=await listen(entry,code,resume,port);
      rollback=true;
    }
    return {ticket:current.authorize().split("#")[1],rollback,current:current.version};
  }
  const dir=await active(root).catch(()=>{
    console.error("Alex · Cached release failed verification. Reopening original version.");
    return null;
  });
  if(!dir)current=await listen(entry,code,options.resume,options.port);
  else try{
    entry=await loadConsole(dir);code=dir;
    current=await listen(entry,code,options.resume,options.port);
  }catch{
    console.error("Alex · Update failed. Reopening original version.");
    entry=start;code=root;
    current=await listen(entry,code,options.resume,options.port);
  }
  return ()=>current;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  // Multiple shortcuts in the same installation must never create two bots.
  // This lock accepts no data and disappears automatically on process exit.
  if(["win32","linux"].includes(process.platform)){
    const key=createHash("sha256").update(import.meta.url.toLowerCase()).digest("hex").slice(0,32);
    const address=process.platform==="win32"?String.raw`\\.\pipe\alex-`+key:"\0alex-"+key;
    const guard=localLock(socket=>socket.destroy());
    guard.once("error",()=>{
      console.error("Alex is already running or cannot obtain the installation lock. Use the original console. Press Enter there for a new private link.");
      process.exit(1);
    });
    await new Promise(done=>guard.listen(address,done));
    guard.unref();
  }
  const args=process.argv.slice(2);
  const port=args.includes("--port")?Number(args[args.lastIndexOf("--port")+1]):0;
  if(!Number.isInteger(port)||port<0||port>65535)throw Error("Invalid port");
  const remote=args.includes("--server");
  const terminal=remote&&process.stdin.isTTY?channel=>{
    console.log("Alex · "+(channel==="update"?"Software update":channel==="manage"?"Robot management":channel==="qq"?"QQ":"WeChat")+" | Enter the 6 digits from your own Alex wizard to grant admin access (2 min). Ignore unknown requests.");
  }:undefined;
  let input,stopping=false;
  const takeTerminal=process.stdin.isTTY?()=>{
    // Hand the console over to OpenSSH before it can request any credentials.
    input?.close();
    console.log("Alex · SSH | Verify the host fingerprint before accepting. Enter credentials only at OpenSSH prompts.");
    return ()=>{if(!stopping)listen()};
  }:undefined;
  const live=await managed(fileURLToPath(new URL(".",import.meta.url)),{port,remote,terminal,sshOptions:{takeTerminal},resume:args.includes("--resume"),channel:args.find(x=>["wechat","qq"].includes(x))});
  const show=()=>{
    const url=live().authorize();
    console.log("Alex · Private console (one use, 10 min)\n"+url+"\nEnter for a fresh link. Ctrl+C to stop.");
    return url;
  };
  const url=terminal||remote&&!process.stdin.isTTY?null:show();
  if(remote&&!process.stdin.isTTY)console.log("Alex · Background server. No admin link is printed to service logs. For management restart in a private interactive terminal.");
  if(terminal)console.log("Alex · Server ready | Continue in the Alex wizard. Enter for a manual private link. Ctrl+C to stop.");
  function listen(){
    input=createInterface({input:process.stdin,output:process.stdout});
    input.on("SIGINT",()=>process.emit("SIGINT"));
    input.on("line",line=>{
      const value=line.trim();
      if(!value)return show();
      if(terminal)console.log(live().confirm(value)?"Approved. Return to Alex.":"Invalid or expired code. Retry in Alex.");
    });
  }
  if(process.stdin.isTTY)listen();
  if(!remote&&args.includes("--open")){
    const win=process.platform==="win32";
    const child=spawn(win?"rundll32.exe":process.platform==="darwin"?"open":"xdg-open",win?["url.dll,FileProtocolHandler",url]:[url],{stdio:"ignore",windowsHide:true});
    child.on("error",()=>console.log("Open the local address above in a browser."));
  }
  const stop=async()=>{
    const service=live();
    stopping=true;
    process.stdin.pause();
    service.server.closeAllConnections();
    await service.retire();
    process.exit(0);
  };
  process.once("SIGINT",stop);
  process.once("SIGTERM",stop);
}
