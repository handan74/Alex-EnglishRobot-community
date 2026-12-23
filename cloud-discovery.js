import {createHash} from "node:crypto";
import {writeFile,rm} from "node:fs/promises";
import {validateTarget,makeConfig} from "./config.js";
import {rank} from "./source-update.js";
import {version} from "./release-info.js";

const fail=(reason="discovery")=>{throw Object.assign(Error("Cannot verify deployment"),{reason})};
const uuid=/^[a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12}$/i;
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const script=/^alex-[a-f0-9]{24}$/;
const marker=/^INSTALL_[A-F0-9]{24}$/;
const requestFor=(run,account,name)=>(...args)=>run([...args,"--name",name,"--json"],undefined,account).then(JSON.parse);

// The token only travels between the local Wrangler subprocess and this fixed API origin.
async function names(run,account){
  if(!/^[a-f0-9]{32}$/.test(account))fail();
  const auth=JSON.parse(await run(["auth","token","--json"],undefined,account));
  if(!["oauth","api_token"].includes(auth.type)||!auth.token)fail();
  const results=new Set();
  for(let page=1;page<=100;page++){
    const url="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/workers?page="+page+"&per_page=100";
    const response=await fetch(url,{headers:{Authorization:"Bearer "+auth.token},redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!response.ok)fail();
    const {success,result,result_info:info}=await response.json();
    if(!success||!Array.isArray(result)||info?.page!==page||!Number.isInteger(info.total_pages))fail();
    for(const row of result){
      if(typeof row.name!=="string")fail();
      if(script.test(row.name))results.add(row.name);
    }
    if(page>=info.total_pages)return results;
  }
  fail();
}

export function diagnostics(bindings){
  const names=bindings.filter(b=>b.type==="secret_text").map(b=>b.name);
  // A hidden override can also mean "disabled". Never infer a default from it.
  const hiddenModels=bindings.filter(b=>b.type!=="plain_text"&&
    ["TTS_MODEL","IMAGE_MODEL","MEDIA_SERVICES"].includes(b.name)).map(b=>b.name);
  const vars=Object.fromEntries(bindings.filter(b=>b.type==="plain_text"&&
    ["AUDIO_MODEL","PDF_MODEL","VISION_MODEL","TTS_MODEL","IMAGE_MODEL","TTS_VOICE"].includes(b.name)).map(b=>[b.name,b.text]));
  return {profileOrigin:bindings.find(b=>b.name==="PROFILE_ORIGIN"&&b.type==="plain_text")?.text||"",vars,hiddenModels,qq:names.includes("QQ_CONFIG"),web:bindings.some(b=>b.name==="PROFILE_ORIGIN"&&!!b.text),
    settings:{workersAI:bindings.some(b=>b.type==="ai"&&b.name==="AI")},
    independent:["audio","vision","speech","image","pdf"].filter(k=>names.includes("SERVICE_"+k.toUpperCase()))};
}

export function fingerprintOf(item){
  return hash(item.resources.bindings.map(b=>[b.name,b.type,b.namespace_id,b.text,b.json,b.class_name,b.script_name]).sort(([a],[b])=>a.localeCompare(b)));
}

export async function inspect(run,account,name){
  if(!script.test(name)||!/^[a-f0-9]{32}$/.test(account))fail();
  const request=requestFor(run,account,name);
  const {versions}=await request("deployments","status");
  const revision=versions?.[0]?.version_id;
  if(versions?.length!==1||versions[0].percentage!==100||!uuid.test(revision))fail("cloudSplit");
  const item=await request("versions","view",revision);
  if(item.id!==revision)fail("cloudChanged");
  const bindings=item.resources?.bindings;
  if(!Array.isArray(bindings))fail();
  const map=new Map(bindings.map(b=>[b.name,b]));
  const edition=map.get("ALEX_EDITION"),chat=map.get("CHAT");
  if(edition?.type==="plain_text"&&edition.text!==makeConfig().vars.ALEX_EDITION)return;
  if(map.size!==bindings.length||edition?.type!=="plain_text"||chat?.type!=="durable_object_namespace"||
    chat.class_name!=="EnglishChat"||!uuid.test(chat.namespace_id)||(chat.script_name&&chat.script_name!==name)||
    bindings.some(b=>b.name!=="CHAT"&&!(b.name==="AI"&&b.type==="ai")&&!["plain_text","json","secret_text"].includes(b.type)))fail();
  const secrets=bindings.filter(b=>b.type==="secret_text").map(b=>b.name);
  const markers=secrets.filter(n=>marker.test(n));
  if(markers.length!==1)fail();
  validateTarget({account,name,marker:markers[0]},[{id:account}],secrets);
  const tag=item.annotations?.["workers/tag"]||"";
  const current=tag.startsWith("alex-")?tag.slice(5):"";
  if(tag&&rank(current)<0n)fail();
  const blocked=rank(current)>rank(version)||!!current&&!current.includes("-rc.")&&version.includes("-rc.");
  const ref={linked:true,name,account,identity:hash([markers[0],chat.namespace_id])};
  const fingerprint=fingerprintOf(item);
  return {ref,fingerprint,request,account,bindings,marker:markers[0],report:diagnostics(bindings),live:{target:name,revision,current,build:version,blocked}};
}

export function discovery(run,accounts,special){
  let offers=new Map(),upgrade;
  function reset(){offers.clear();upgrade=null}
  async function verify(ref){
    if(ref.legacy){
      if(!special)fail();
      const found=await special.discover(await accounts());
      if(!found||found.ref.name!==ref.name||found.ref.identity!==ref.identity)fail("cloudChanged");
      return found;
    }
    if(!(await accounts()).some(a=>a.id===ref.account))fail();
    const found=await inspect(run,ref.account,ref.name);
    if(!found||found.ref.identity!==ref.identity)fail("cloudChanged");
    return found;
  }
  async function list(){
    reset();
    const entries=await accounts();
    const matches=[];
    let partial=false;
    const offer=found=>{
      if(!found)return;
      const ticket=crypto.randomUUID();
      const {ref,live,report}=found;
      offers.set(ticket,{ref,revision:live.revision,expires:Date.now()+300000});
      matches.push({ticket,target:ref.name,account:found.account.slice(-8),current:live.current,qq:report.qq,legacy:!!ref.legacy});
    };
    if(special)try{offer(await special.discover(entries))}catch{partial=true}
    for(const {id} of entries){
      try{
        for(const name of await names(run,id)){
          try{offer(await inspect(run,id,name))}catch{partial=true}
        }
      }catch{partial=true}
    }
    if(partial&&!matches.length)fail();
    return {matches,partial,accounts:entries.map(({id,name})=>({id,name}))};
  }
  async function link(data){
    const choice=offers.get(data.ticket);
    reset();
    if(!choice||choice.ref.name!==data.confirm||choice.expires<=Date.now())fail("cloudChanged");
    const found=await verify(choice.ref);
    if(found.live.revision!==choice.revision||choice.expires<=Date.now())fail("cloudChanged");
    return found;
  }
  async function manage(ref,data){
    const {op}=data;
    if(["cloudInspect","cloudList","cloudLogin"].includes(op)){
      const {live,report}=await verify(ref);
      return op==="cloudInspect"?{...report,...live,linked:true}:{...live,linked:true,qq:report.qq};
    }
    if(ref.legacy||!["cloudVersion","cloudUpgrade"].includes(op))fail("other");
    const prior=upgrade;
    upgrade=null;
    if(op==="cloudVersion"){
      const {live,fingerprint}=await verify(ref);
      upgrade={...live,fingerprint,expires:Date.now()+300000};
      return live;
    }
    if(!prior||prior.blocked||prior.current===version||prior.target!==ref.name||data.confirm!==ref.name||
      data.build!==version||data.revision!==prior.revision)fail("cloudChanged");
    const check=async()=>{
      const found=await verify(ref);
      if(found.live.revision!==prior.revision||found.fingerprint!==prior.fingerprint||Date.now()>=prior.expires)fail("cloudChanged");
      return found;
    };
    const {report,request,account}=await check();
    const {main,compatibility_date,compatibility_flags,alias,build,ai,durable_objects}=makeConfig(report.settings);
    const config={name:ref.name,main,compatibility_date,compatibility_flags,alias,build,ai,durable_objects};
    return publish({run,request,account,config,check,prior,tag:"alex-"+version,inspect:()=>verify(ref),configFingerprint:fingerprintOf});
  }
  return {list,link,manage,reset,verify};
}

// Both kinds of linked installations use an upload without routes, cron, migrations
// or new variables. Require identical bindings before moving production traffic.
export async function publish({run,request,account,config,check,prior,tag,inspect,configFingerprint}){
  const path=".alex-deploy-"+crypto.randomUUID()+".json";
  await writeFile(path,JSON.stringify(config),{flag:"wx",mode:0o600});
  try{
    const message="Alex "+crypto.randomUUID();
    const args=["--config",path,"--name",config.name];
    await run(["versions","upload",...args,"--keep-vars","--tag",tag,"--message",message],undefined,account);
    const rows=(await request("versions","list")).filter(v=>v.annotations?.["workers/message"]===message&&v.annotations?.["workers/tag"]===tag);
    if(rows.length!==1||!uuid.test(rows[0].id)||rows[0].id===prior.revision)fail("cloudChanged");
    const candidate=await request("versions","view",rows[0].id);
    if(candidate.id!==rows[0].id||configFingerprint(candidate)!==prior.fingerprint)fail("cloudChanged");
    await check();
    try{
      await run(["versions","deploy",candidate.id+"@100%",...args,"--yes"],undefined,account);
      const result=await inspect();
      if(result.live.current!==version||result.live.revision!==candidate.id||result.fingerprint!==prior.fingerprint)fail("cloudVerify");
      return result.live;
    }catch{fail("cloudVerify")}
  }finally{await rm(path,{force:true})}
}
