// Native control plane. Local commands never pass through an HTTP listener.
// Only OAuth callbacks and explicitly paired SSH loopback connections use HTTP.
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {lstatSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {robotSpaces} from './bots.js';
import {desktopAccess,cloudApi} from './private.js';
import {localTunnel} from './tunnel.js';
import {throughTunnel} from './handoff.js';
import {updatePair} from './paired-update.js';
import {personal,version,releaseNotes} from './release-info.js';
import {provider,settings,connect,preferences,styles,levels} from './native-setup.mjs';
import {listModels} from './models.js';
import {generate} from './worker.js';
import {createBridge} from './bridge.mjs';

const controls=new Set(('status diagnose probeFeature closeChecks qqScan qqScanPoll qqScanCancel poll cancel refreshWX refreshQQ rotate '+
  'stop start resume update wx qq cloudQR cloudDeploy cloudQQ cloudList cloudLink cloudLogin cloudInspect cloudUpdate cloudCheck cloudProgress cloudInstall '+
  'cloudOriginal cloudOriginalUpgrade cloudVersion cloudUpgrade').split(' '));
const routes={
  control:controls,bots:new Set(['list','rename','create','select','restore','previewLife','confirmLife']),
  desktop:new Set(['resume','start','poll','prepare','cancel']),
  chatgpt:new Set(['begin','poll','cancel','accounts','models','retry','logout','welcome'])
};
const reject=reason=>{throw Object.assign(Error('Command failed'),{reason})};
const tunnelOrigin='http://127.0.0.1:47821';
const validKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const onlineFetch=globalThis.fetch;
async function viaSSH(path,headers={},body){
  const response=await onlineFetch(tunnelOrigin+path,{method:body?'POST':'GET',
    headers:body?{'content-type':'application/json',origin:tunnelOrigin,...headers}:headers,
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(300000),redirect:'error'});
  const chunks=[];let size=0;
  for await(const chunk of response.body){
    if((size+=chunk.length)>16000000)reject('serverMismatch');
    chunks.push(chunk);
  }
  const text=Buffer.concat(chunks).toString('utf8');
  if(!body)return text;
  if(!response.headers.get('content-type')?.startsWith('application/json'))reject('serverMismatch');
  return {status:response.status,body:JSON.parse(text),token:response.headers.get('x-private')};
}

export function desktopRoot(){
  if(!process.env.LOCALAPPDATA)reject('storage');
  let path=process.env.LOCALAPPDATA;
  for(const name of [personal?'AlexPersonal':'AlexCommunity','Desktop-rc12','app']){
    path=join(path,name);
    const stat=lstatSync(path,{throwIfNoEntry:false});
    if(stat&&!stat.isDirectory())reject('storage');
    if(!stat)mkdirSync(path,{mode:0o700});
  }
  return path;
}

export function manager(root,code=process.cwd(),transport=viaSSH,handoff=throughTunnel){
  const spaces=robotSpaces(root,false,code);
  let last=0,retired=false,session,peer,trial,oauth,oauthTimer,bridge;
  const pair=updatePair();
  const tunnel=localTunnel({takeTerminal:()=>()=>{},launch:(path,args,opts)=>{
    if(args.at(-5)!=='-p'||args.at(-3)!=='-l')reject('sshInput');
    return spawn(join(code,'..','SshConsole.exe'),[args.at(-1),args.at(-2),args.at(-4)],{...opts,stdio:'ignore',windowsHide:false});
  }});
  const edition=personal?'Personal':'Community';
  const id=crypto.randomUUID();
  const clearPrivate=()=>{session=bridge=trial=undefined;};
  function stopOAuth(){
    clearTimeout(oauthTimer);
    oauth?.close();oauth=undefined;
  }
  function disconnect(){
    pair.clear();tunnel.stop();peer=null;clearPrivate();
  }
  function deviceId(){
    const file=join(root,'native-device-id');
    let info=lstatSync(file,{throwIfNoEntry:false});
    if(!info){writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});info=lstatSync(file);}
    if(!info.isFile()||info.size!==64||info.nlink>1)reject('storage');
    const key=readFileSync(file,'utf8');
    if(!validKey(key))reject('storage');
    return key;
  }
  async function connectSSH(ticket,updateKey){
    if(!validKey(ticket))reject('serverMismatch');
    const page=await transport('/');
    const nonce=page.match(/<script nonce="([a-f0-9]{48})"/)?.[1];
    if(!nonce||!page.includes('<title>Alex '+edition+' ·'))reject('serverMismatch');
    const result=await transport('/authorize',{'x-preview':nonce},{ticket});
    if(!validKey(result.body?.admin)||result.status!==200)reject('serverMismatch');
    const candidate={'x-preview':nonce,'x-admin':result.body.admin};
    const check=await transport('/init',candidate,{id});
    if(!check.body?.remote||check.status!==200||!check.body.version||!check.body.levels||!check.body.styles)reject('serverMismatch');
    clearPrivate();peer=candidate;
    if(updateKey)pair.accept(updateKey);
  }
  async function runtimeModel(){
    if(!validKey(session))return;
    if(!peer)return spaces.current.runtime.values?.model?.MODEL;
    try{
      const status=await command('control',{op:'status'});
      if(status.running&&!status.cloud)return status.model;
    }catch{/* A missing version hint must not hide the usage report. */}
  }
  async function privateRequest(path,body){
    if(!validKey(session))return new Response(null,{status:401});
    if(peer){
      const response=await transport('/api/'+path,{...peer,'x-private':session},body);
      return Response.json(response.body,{status:response.status});
    }
    const {runtime}=spaces.current;
    const cookie='__Host-alex='+session;
    const link=runtime.settingsConnection();
    if(link)return cloudApi(link.origin,'/api/'+path,JSON.stringify(body),cookie);
    if(!runtime.chat||!runtime.running)return new Response(null,{status:401});
    const mapped=path==='backup-part'?'restorePart':path==='word-file'?'wordFile':null;
    return runtime.exclusive(()=>runtime.chat.fetch(new Request('https://internal/'+(mapped?'manage':path),{
      method:'POST',headers:{cookie},body:JSON.stringify(mapped?{...body,op:mapped}:body)
    })));
  }
  async function command(route,data={}){
    if(retired)reject('closed');
    const space=spaces.current,{runtime,plans}=space;
    const op=data.op;
    if(route==='control'&&op==='resumeSaved'&&!peer){
      if(!runtime.saved()||runtime.values)reject('missing');
      await runtime.exclusive(()=>runtime.resume(true));return runtime.status();
    }
    if(route==='ssh'){
      if(op==='disconnect'){disconnect();return {}}
      if(op==='serverCheck'||op==='serverInstall')return pair.execute({op:op==='serverCheck'?'check':'install',confirm:data.confirm});
      if(peer)reject('sshBusy');
      let reply;
      if(op==='pair'||op==='manual'){
        reply=await handoff({op:op==='manual'?'begin':'poll',channel:'manage',id:data.id});
        if(reply.ticket){
          await connectSSH(reply.ticket,reply.updateKey);tunnel.keep(data.id);
          return {connected:true};
        }
      }else reply=await tunnel.action(data);
      if(reply.reason)reject(reply.reason);
      return reply;
    }
    if(!routes[route]?.has(op)&&!['ticket','init','models','probe','connect','message','reset','save'].includes(route))reject('unsupported');
    if(route==='desktop')data={op,request:data.request,...(peer?{browser:deviceId()}:{})};
    if(route==='ticket'){
      if(!/^ALX1[a-f0-9]{48}$/.test(data.ticket))reject('ticket');
      if(peer){
        const response=await transport('/api/login',peer,{ticket:data.ticket});
        if(response.status!==200||!validKey(response.token))reject('ticket');
        return {session:response.token};
      }
      if(!runtime.chat||!runtime.running)reject('missing');
      const result=await runtime.exclusive(()=>runtime.chat.fetch(new Request('https://internal/login',{
        method:'POST',body:JSON.stringify({ticket:data.ticket})
      })));
      const token=result.headers.get('set-cookie')?.match(/^__Host-alex=([0-9a-f]{64});/)?.[1];
      if(!result.ok||!validKey(token))reject('ticket');
      return {session:token};
    }
    if(peer){
      const result=await transport('/'+route,peer,{id,...data});
      if(result.status!==200)reject(result.body.reason||'serverLost');
      if(result.body.admin){
        if(!validKey(result.body.admin))reject('serverMismatch');
        peer['x-admin']=result.body.admin;
        delete result.body.admin;clearPrivate();
      }
      return result.body;
    }
    if(route==='init'){
      let saved;
      try{saved=await preferences(space.dir);}catch{}
      return {styles,levels,version,releaseNotes,saved,remote:false,background:spaces.background};
    }
    if(route==='control'&&op==='cloudUpdate'&&data.extras?.profileOrigin){
      const u=new URL(data.extras.profileOrigin);
      if(u.protocol!=='https:'||u.origin!==data.extras.profileOrigin||u.port)reject('domain');
    }
    if(route==='desktop')return runtime.exclusive(()=>desktopAccess(runtime,data));
    if(route==='bots'){
      if(op==='list')return {current:space.id,bots:spaces.list()};
      if(runtime.job||runtime.cloud.tools.busy)reject('updateBusy');
      return runtime.exclusive(async()=>{
        if(space!==spaces.current)reject('changed');
        if(op==='rename'){spaces.rename(data);return {}}
        if(op==='previewLife'||op==='confirmLife'){
          const result=await spaces.manage(data,()=>!retired&&spaces.current===space);
          if(result.reset||data.action==='toggle'&&op==='confirmLife')clearPrivate();
          return result;
        }
        spaces.select(data);clearPrivate();stopOAuth();return {reset:true};
      });
    }
    if(route==='control'){
      const result=await runtime.execute(data,provider,settings,()=>trial?.model);
      if(op==='cloudLink'||op==='cloudDeploy'||result?.active&&result.persist)spaces.remember(space);
      if(op==='stop')clearPrivate();
      if(op==='status')result.background=spaces.background;
      return result;
    }
    if(route==='chatgpt'){
      if(op==='begin'){
        stopOAuth();
        const server=oauth=createServer(async(req,res)=>{
          const origin='http://127.0.0.1:'+server.address()?.port;
          if(req.method!=='GET'||origin!=='http://'+req.headers.host||!req.url.startsWith('/auth/callback?')){
            res.writeHead(404);res.end();return;
          }
          const ok=await plans.callback(new URL(req.url,origin).searchParams).catch(()=>false);
          res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'});
          res.end(ok?'登录成功，请返回 Alex。':'授权未通过，请返回 Alex 重新登录。');
          if(ok&&oauth===server)stopOAuth();
        });
        await new Promise((done,fail)=>server.once('error',fail).listen(0,'127.0.0.1',done));
        oauthTimer=setTimeout(stopOAuth,600000);oauthTimer.unref();
      }else if(op==='cancel')stopOAuth();
      return plans.action(data,oauth?'http://127.0.0.1:'+oauth.address().port:undefined);
    }
    if(route==='save'){await preferences(space.dir,data.choice);return {}}
    if(route==='reset'){trial=undefined;return {}}
    if(route==='message'){
      if(!trial||Date.now()>trial.until)reject('expired');
      return trial.send(data.text,data.choice);
    }
    const creds=data.credentials;
    if(route==='models'){
      const {API_BASE,API_KEY}=provider(creds,false);
      return {names:(await listModels(API_BASE,API_KEY)).slice(0,500)};
    }
    const model=creds?.kind==='chatgpt'?plans.bind(plans.select(creds)):provider(creds,true);
    if(route==='probe'){
      if(!data.consent)reject('consent');
      const start=performance.now();await generate(model,[],'Hi');
      return {elapsedMs:Math.round(performance.now()-start)};
    }
    if(route==='connect'){
      const result=await connect(data.choice,model);
      trial={model,send:result.send,until:Date.now()+1800000};
      return {greeting:result.greeting};
    }
    reject('unsupported');
  }
  async function handle(request){
    const {id:seq,op,args}=request;
    if(request.v!==1||request.edition!==edition||!Number.isSafeInteger(seq)||seq<=last)return {v:1,id:0,ok:false,error:'protocol'};
    last=seq;
    const ok=value=>({v:1,id:seq,ok:true,value});
    const error=reason=>({v:1,id:seq,ok:false,error:reason});
    try{
      if(op==='admin'){
        const {route,data}=args;
        if(route==='detach'){clearPrivate();return ok({payload:{}});}
        if(!Object.hasOwn(routes,route)&&!['ticket','init','models','probe','connect','message','reset','save','ssh'].includes(route))reject('unsupported');
        const result=await command(route,data);
        if(route==='desktop'||route==='ticket'){
          if(validKey(result.session)){
            session=result.session;
            bridge=createBridge(edition,null,{request:privateRequest,runtimeModel,login:async()=>true});
            await bridge({id:1,v:1,op:'hello',edition});
            await bridge({id:2,v:1,op:'login',edition,instance:'cloud',args:{}});
            return ok({payload:{approved:true}});
          }
          if(result.session)reject('serverMismatch');
        }
        if(route==='control'&&data.op==='cloudInspect'){
          const {settings,linked,qq,target,independent,current,revision,web}=result;
          return ok({payload:{settings,linked,qq,target,independent,current,revision,web}});
        }
        return ok({payload:result||{}});
      }
      if(!bridge||!session||op==='login'||op==='exampleVerify'||op==='fixtureApproval')return error('locked');
      const reply=await bridge({...request,id:seq+2,instance:'cloud'});
      if(reply.error==='locked'||op==='logout'||op==='action'&&args?.name==='switchSpace')clearPrivate();
      return {...reply,id:seq};
    }catch(e){return error(/^[a-zA-Z]{2,40}$/.test(e.reason)?e.reason:'unavailable')}
  }
  return {handle,spaces,async close(){retired=true;stopOAuth();disconnect();await spaces.close()}};
}
