import {inspect,fingerprintOf} from "./cloud-discovery.js";
import {rank} from "./source-update.js";
import {validateTarget} from "./config.js";

const reject=(reason="cloudChanged")=>{throw Object.assign(Error("Cloud operation stopped"),{reason})};
const validId=id=>typeof id==="string"&&/^[a-f0-9]{8}(?:-?[a-f0-9]{4}){3}-?[a-f0-9]{12}$/i.test(id);
const pauseName="ALEX_STOPPED";
function core(bindings){
  return fingerprintOf({resources:{bindings:bindings.filter(b=>b.name!==pauseName)}});
}

// A link to an existing worker isn't permission to destroy the deployment.
// Never use a user-provided URL, Wrangler delete --force or a zone/DNS write.
export async function cloudLife(ref,action,expected,{run,accounts},valid=()=>true){
  if(!ref||ref.legacy||!["toggle","destroy"].includes(action)||ref.linked&&action==="destroy")reject("protectedBot");
  const {account,name}=ref;
  if(!/^[a-f0-9]{32}$/.test(account)||!/^alex-[a-f0-9]{24}$/.test(name))reject();
  const entries=await accounts();
  if(!entries.some(a=>a.id===account))reject();
  if(!ref.linked)validateTarget(ref,entries);
  const verify=async()=>{
    const found=await inspect(run,account,name);
    if(!found||(ref.linked?ref.identity!==found.ref.identity:ref.marker!==found.marker))reject();
    return found;
  };
  const live=await verify();
  const {revision,current}=live.live;
  const stopped=live.bindings.some(b=>b.name===pauseName&&b.type==="plain_text"&&b.text==="on");
  if(live.bindings.some(b=>b.name===pauseName)&&!stopped)reject();
  if(action==="toggle"&&rank(current)<rank("0.6.3-rc.33"))reject("oldBot");
  const auth=JSON.parse(await run(["auth","token","--json"],undefined,account));
  if(!["oauth","api_token"].includes(auth.type)||!auth.token)reject();
  const api=async(path,method="GET",body)=>{
    const res=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/"+path,{
      method,headers:{Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},
      redirect:"error",signal:AbortSignal.timeout(20000),body:body&&JSON.stringify(body)
    });
    if(!res.ok)reject("lifeNetwork");
    if(method==="DELETE"&&res.status===204)return;
    const data=await res.json();
    if(data.success!==true)reject("lifeNetwork");
    return data.result;
  };
  const worker=await api("workers/"+name);
  if(worker?.name!==name||!validId(worker.id))reject();
  const path="workers/"+worker.id;
  const stamp={id:worker.id,revision,identity:live.ref.identity,fingerprint:live.fingerprint,
    qq:live.report.qq,stopped,account:account.slice(-8),name};
  if(expected&&JSON.stringify(expected)!==JSON.stringify(stamp))reject();
  if(action==="destroy"){
    const refs=worker.references;
    if(!refs||!["domains","workers","durable_objects","queues","dispatch_namespace_outbounds"].every(k=>Array.isArray(refs[k]))||
       Object.values(refs).some(v=>!Array.isArray(v)||v.length)||worker.tail_consumers?.length||worker.tags?.length)reject("sharedBot");
    const routes=await api("services/"+name+"/environments/production/routes?show_zonename=true");
    if(!Array.isArray(routes)||routes.length)reject("sharedBot");
    if(!expected)return stamp;
    const fresh=await verify();
    if(fresh.live.revision!==revision||fresh.fingerprint!==stamp.fingerprint)reject();
    if(!valid())reject("lifeChanged");
    try{await api(path,"DELETE")}catch{reject("lifeUncertain")}
    return stamp;
  }
  const latest=await api(path+"/versions/latest");
  if(latest?.id!==revision)reject("cloudSplit");
  if(!expected)return stamp;
  // Stage a single plain variable. Never deploy unrelated pending versions.
  if(!valid())reject("lifeChanged");
  const tag="alex-"+current;
  const next=await api(path+"/versions/latest","PATCH",{
    env:{[pauseName]:stopped?null:{type:"plain_text",text:"on"}},
    annotations:{"workers/tag":tag,"workers/message":stopped?"Resume Alex":"Pause Alex"}
  });
  if(!validId(next?.id)||next.id===revision||next.number!==latest.number+1)reject();
  const candidate=await live.request("versions","view",next.id);
  const vars=candidate.resources?.bindings;
  if(candidate.id!==next.id||candidate.annotations?.["workers/tag"]!==tag||!Array.isArray(vars)||
    core(vars)!==core(live.bindings)||vars.filter(b=>b.name===pauseName).length!==(stopped?0:1)||
    !stopped&&!vars.some(b=>b.name===pauseName&&b.type==="plain_text"&&b.text==="on"))reject();
  const fresh=await verify();
  if(fresh.live.revision!==revision||fresh.fingerprint!==stamp.fingerprint)reject();
  if(!valid())reject("lifeChanged");
  try{
    await run(["versions","deploy",next.id+"@100%","--name",name,"--yes"],undefined,account);
    const after=await verify();
    if(after.live.revision!==next.id||after.fingerprint!==fingerprintOf(candidate))reject();
  }catch{reject("lifeUncertain")}
  return {...stamp,stopped:!stopped};
}
