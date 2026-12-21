// Sign in with ChatGPT for the user's own loopback console. Never bundled in a Worker.
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {mkdirSync} from "node:fs";
import {join} from "node:path";
import {jwtVerify,createLocalJWKSet} from "jose";
import {info,privateFile,openStore} from "./selfhost.js";

const issuer="https://auth.openai.com",accounts=issuer+"/api/accounts";
const resource="https://api.openai.com/v1",dynamic="dynamic_agent_client";
const permission="chatgpt.tokens.use.direct";
const random=()=>randomBytes(32).toString("base64url");
const fail=(reason,status)=>{throw Object.assign(Error("ChatGPT request failed"),{reason,status})};
const text=v=>typeof v==="string"&&v.length>0&&!/\s/.test(v);
const allowed=s=>s?.scope?.split(/\s+/).includes(permission);
const delay=ms=>new Promise(done=>setTimeout(done,ms));
async function request(url,options={},seconds=15){
  try{return await fetch(url,{...options,redirect:"error",signal:AbortSignal.timeout(seconds*1000)})}
  catch{fail("planNetwork")}
}
const form=(url,fields)=>request(url,{method:"POST",body:new URLSearchParams(fields)});
async function exchange(fields){
  const response=await form(accounts+"/oauth/token",{resource,...fields});
  const body=await response.json().catch(()=>null);
  if(response.status===403&&!body)fail("planBlocked");
  if(!response.ok){
    const code=body?.error?.code||body?.error;
    if(["invalid_grant","invalid_refresh_token","token_expired","refresh_token_expired","refresh_token_invalidated","refresh_token_reused"].includes(code))fail("planExpired");
    fail(response.status>=500?"planNetwork":"planAuth");
  }
  if(!body||!text(body.access_token)||body.token_type?.toLowerCase()!=="bearer"||
    !Number.isFinite(body.expires_in)||body.expires_in<=0)fail("planAuth");
  return body;
}
async function publicKeys(){
  const res=await request(issuer+"/.well-known/jwks.json");
  if(res.status===403)fail("planBlocked");
  if(!res.ok)fail("planNetwork");
  try{
    const jwks=await res.json();
    if(!jwks.keys?.some(k=>k.kty==="RSA"&&k.use!=="enc"))fail("planNetwork");
    return createLocalJWKSet(jwks);
  }catch{fail("planNetwork")}
}
async function identity(token,client,nonce,keys){
  try{
    const {payload:p}=await jwtVerify(token,keys,{issuer,audience:client,algorithms:["RS256"],
      requiredClaims:["exp","iat","sub","nonce"]});
    if(!text(p.sub)||p.nonce!==nonce||p.iat>Date.now()/1000+60||
      ((p.azp!=null||Array.isArray(p.aud)&&p.aud.length>1)&&p.azp!==client))fail("planAuth");
    return p;
  }catch{fail("planAuth")}
}
function tokens(body,old){
  const refresh=body.refresh_token;
  if((old||body.scope?.split(" ").includes("offline_access"))&&!text(refresh))fail("planExpired");
  return {access:body.access_token,refresh,scope:body.scope??old?.scope??"",expires:Date.now()+body.expires_in*1000};
}
function rejected(code,status){
  if(code==="subscription_sharing_usage_limit_exceeded")fail("planLimit",429);
  if(code==="subscription_sharing_usage_unavailable"||code==="subscription_sharing_user_unavailable")fail("planNetwork",503);
  if(code==="subscription_sharing_user_not_eligible"||status===403)fail("planDenied",403);
  if(code==="subscription_sharing_unsupported_capability")fail("planCapability",400);
  if(status===401)fail("planAuth",401);
  if(status===429)fail("planRate",429);
  fail(status>=500?"planNetwork":"planReply",status);
}
async function readStream(res){
  if(!res.body)fail("planReply");
  let buffer="",answer="",size=0;
  for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
    if((size+=chunk.length)>8*1024*1024)fail("planReply");
    buffer+=chunk;
    for(;;){
      const match=/\r?\n\r?\n/.exec(buffer);
      if(!match)break;
      const event=buffer.slice(0,match.index);
      buffer=buffer.slice(match.index+match[0].length);
      const data=event.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trimStart()).join("\n");
      if(!data||data==="[DONE]")continue;
      const item=JSON.parse(data);
      if(item.type==="response.output_text.delta"&&typeof item.delta==="string")answer+=item.delta;
      if(["error","response.failed","response.incomplete"].includes(item.type))
        rejected(item.response?.error?.code||item.error?.code||item.code);
      if(item.type==="response.completed"){
        const r=item.response;
        if(r?.error||r?.status&&r.status!=="completed")rejected(r?.error?.code);
        const content=answer||r?.output?.flatMap(o=>o.content||[]).filter(i=>i.type==="output_text").map(i=>i.text).join("");
        if(!content?.trim())fail("planReply");
        return {content,usage:r?.usage};
      }
    }
  }
  fail("planReply");
}
function inputMessages(messages){
  return messages.map(({role,content})=>({
    role:role==="system"?"developer":role,
    content:Array.isArray(content)?content.map(c=>{
      if(c.type==="text")return {type:"input_text",text:c.text};
      if(c.type==="image_url"&&c.image_url?.url?.startsWith("data:image/"))return {type:"input_image",image_url:c.image_url.url};
      fail("planCapability");
    }):content
  }));
}

export class ChatGPT {
  constructor(root){
    this.dir=join(root,".alex-local");
    this.users=new Map();
    this.jobs=new Map();
  }
  async load(create=false){
    if(this.db)return;
    if(this.loading)return this.loading;
    if(!info(this.dir)&&create)mkdirSync(this.dir,{mode:0o700});
    if(!info(this.dir)?.isDirectory()){
      if(!create&&!info(this.dir))return;
      fail("storage");
    }
    if(!create&&!info(join(this.dir,"chatgpt")))return;
    if(!this.loading)this.loading=(async()=>{
      const db=openStore(privateFile(this.dir,create,"chatgpt"));
      try{
        db.sql.exec("PRAGMA secure_delete=ON");
        this.host=await db.get("host")||"urn:uuid:"+randomUUID();
        await db.put("host",this.host);
        this.welcome=!!await db.get("welcome");
        for(const user of await db.get("registrations")||[])this.users.set(user.id,user);
        this.db=db;
      }catch(e){db.close();throw e}
    })().finally(()=>{this.loading=null});
    await this.loading;
  }
  async save(){
    const rows=Array.from(this.users.values(),u=>({id:u.id,client:u.client,subject:u.subject,
      ...(u.persist?{persist:true,session:u.session,label:u.label,limited:u.limited}:{})}));
    await this.db.put("registrations",rows);
  }
  async close(){
    this.attempt=null;
    await this.loading;
    await Promise.allSettled([...this.jobs.values()]);
    this.db?.close();this.db=null;this.users.clear();
  }
  serial(id,fn){
    const job=Promise.resolve(this.jobs.get(id)).catch(()=>{}).then(fn);
    this.jobs.set(id,job);
    const end=()=>{if(this.jobs.get(id)===job)this.jobs.delete(id)};
    job.then(end,end);
    return job;
  }
  user(id){
    const u=this.users.get(id);
    if(!u)fail("planExpired");
    return u;
  }
  public(){
    return {users:Array.from(this.users.values(),u=>({id:u.id,label:(u.label||"ChatGPT")+" · "+u.id.slice(0,6),
      signed:!!u.session,enabled:!!allowed(u.session),saved:!!u.persist,limited:!!u.limited})),welcome:this.welcome};
  }
  async begin(origin,id){
    const keys=await publicKeys();
    await this.load(true);
    const u=id?this.user(id):null;
    const a=this.attempt={id:randomUUID(),keys,user:id,client:u?.client,state:random(),nonce:random(),verifier:random(),
      redirect:origin+"/auth/callback",until:Date.now()+600000,phase:"waiting"};
    const query=new URLSearchParams({client_id:a.client||dynamic,ext_agent_host_id:this.host,response_type:"code",
      redirect_uri:a.redirect,resource,scope:"openid profile email offline_access resource.invoke "+permission,
      state:a.state,nonce:a.nonce,code_challenge_method:"S256",
      code_challenge:createHash("sha256").update(a.verifier).digest("base64url")});
    if(!u)query.set("agent_name_hint","Alex Community");
    if(u?.session&&!allowed(u.session))query.set("prompt","consent");
    return {attempt:a.id,url:accounts+"/authorize?"+query};
  }
  progress(id){
    const a=this.attempt;
    if(!a||a.id!==id||Date.now()>=a.until)fail("planTimeout");
    if(a.error)fail(a.error);
    return {phase:a.phase,account:a.account};
  }
  async callback(params){
    const a=this.attempt;
    if(!a||a.phase!=="waiting"||a.until<=Date.now()||params.get("state")!==a.state||
       ["state","client_id","code","error","iss"].some(k=>params.getAll(k).length>1))return false;
    a.phase="verifying";
    try{
      if(params.has("error"))fail("planDeclined");
      const client=params.get("client_id")??a.client,code=params.get("code");
      if(params.has("iss")&&params.get("iss")!==issuer||!text(client)||client===dynamic||!text(code)||
         a.client&&a.client!==client)fail("planAuth");
      const body=await exchange({grant_type:"authorization_code",client_id:client,code,
        redirect_uri:a.redirect,code_verifier:a.verifier});
      const p=await identity(body.id_token,client,a.nonce,a.keys);
      const existing=Array.from(this.users.values()).find(u=>u.client===client);
      if(existing&&(existing.subject!==p.sub||existing.id!==a.user)||a.user&&!existing)fail("planAuth");
      const id=existing?.id||randomUUID();
      await this.serial(id,async()=>{
        if(this.attempt!==a||a.until<=Date.now())fail("planTimeout");
        if(existing?.session&&allowed(existing.session)&&!allowed(body))fail("planScope");
        const u={id,client,subject:p.sub,label:typeof p.email==="string"?p.email.slice(0,200):"ChatGPT",
          session:tokens(body),persist:!!existing?.persist,limited:!!existing?.limited};
        this.users.set(id,u);
        try{await this.save()}catch(e){if(existing)this.users.set(id,existing);else this.users.delete(id);throw e}
        a.phase="done";a.account=id;
      });
      return true;
    }catch(e){a.error=e.reason||"planAuth";return false}
    finally{delete a.state;delete a.nonce;delete a.verifier}
  }
  async logout(id){
    if(this.attempt?.user===id)this.attempt=null;
    return this.serial(id,async()=>{
      const u=this.user(id),refresh=u.session?.refresh;
      u.session=null;u.persist=false;u.label=null;u.catalog=null;u.limited=false;
      await this.save();
      if(!refresh)return {revoked:true};
      for(let retry=0;retry<2;retry++){
        if(retry)await delay(500);
        try{
          const r=await form(accounts+"/oauth/revoke",{client_id:u.client,token:refresh,token_type_hint:"refresh_token"});
          if(r.status===200)return {revoked:true};
          if(r.status<500)break;
        }catch{}
      }
      return {revoked:false};
    });
  }
  async remember(id){
    await this.serial(id,async()=>{
      const u=this.user(id);
      if(!allowed(u.session))fail("planExpired");
      u.persist=true;
      try{await this.save()}catch{u.persist=false;fail("storage")}
    });
  }
  async access(id){
    return this.serial(id,async()=>{
      const u=this.user(id),s=u.session;
      if(!s)fail("planExpired");
      if(!allowed(s))fail("planScope");
      if(s.expires<=Date.now()+60000){
        try{
          if(!s.refresh)fail("planExpired");
          const fresh=await exchange({client_id:u.client,grant_type:"refresh_token",refresh_token:s.refresh});
          u.session=tokens(fresh,s);
          if(u.persist)await this.save();
          if(!allowed(u.session))fail("planScope");
        }catch(e){
          if(e.reason==="planExpired"){u.session=null;u.catalog=null;await this.save()}
          throw e;
        }
      }
      return {u,access:u.session.access};
    });
  }
  async call(id,body){
    if(body&&this.user(id).limited)fail("planLimit",429);
    const {u,access}=await this.access(id);
    if(body&&u.limited)fail("planLimit",429);
    const headers={Authorization:"Bearer "+access};
    try{
      const res=await request(resource+(body?"/responses":"/models"),body?{
        method:"POST",headers:{...headers,"Content-Type":"application/json"},
        body:JSON.stringify({...body,store:false,stream:true})
      }:{headers},body?90:15);
      if(!res.ok){
        const problem=await res.json().catch(()=>null);
        rejected(problem?.error?.code,res.status);
      }
      const result=body?await readStream(res):await res.json();
      if(this.users.get(id)!==u||!u.session)fail("planExpired");
      return result;
    }catch(e){
      if(e.reason==="planLimit"&&this.users.get(id)===u&&u.session){u.limited=true;await this.save()}
      if(e.reason)throw e;
      fail("planReply");
    }
  }
  async catalog(id){
    const u=this.user(id);
    const {models}=await this.call(id);
    if(!Array.isArray(models))fail("planReply");
    u.catalog=models.filter(m=>m?.visibility==="list"&&text(m.slug)&&m.slug.length<=160)
      .map(m=>({slug:m.slug,name:typeof m.display_name==="string"?m.display_name:m.slug}));
    return {models:u.catalog};
  }
  select(data){
    const u=this.user(data.account);
    if(!u.session)fail("planExpired");
    if(!allowed(u.session))fail("planScope");
    if(!u.catalog?.some(m=>m.slug===data.model))fail("planModel");
    return {MODEL:data.model,PLAN_ID:u.id,API_BASE:resource};
  }
  bind(model){
    if(!model.PLAN_ID)return model;
    const id=model.PLAN_ID;
    return {...model,API_BASE:resource,planRequest:async({messages,model})=>{
      const {content,usage}=await this.call(id,{model,input:inputMessages(messages)});
      return Response.json({choices:[{message:{content}}],usage});
    }};
  }
  async action(data,origin){
    const {op,account}=data;
    if(op==="begin")return this.begin(origin,account);
    if(op==="poll")return this.progress(data.attempt);
    if(op==="cancel"){if(this.attempt?.id===data.attempt)this.attempt=null;return {}}
    await this.load();
    if(op==="accounts")return this.public();
    if(op==="models")return this.catalog(account);
    if(op==="logout")return this.logout(account);
    if(op==="welcome"&&this.db){await this.db.put("welcome",true);this.welcome=true;return {}}
    if(op==="retry"){
      const u=this.user(account);
      u.limited=false;await this.save();return {};
    }
    fail("planAuth");
  }
}
