import {hostname} from "node:os";
import {join} from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {readdirSync,readFileSync,unlinkSync,rmdirSync,writeFileSync} from "node:fs";
import {info,privateFile,openStore} from "./selfhost.js";

const fail=(reason="lifeChanged")=>{throw Object.assign(Error("Robot management stopped"),{reason})};
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const stat=file=>{
  const s=info(file);
  if(s&&(!s.isFile()||s.nlink!==1))fail("lifeStorage");
  return s;
};
const dir=path=>{
  const d=info(path);
  if(d&&!d.isDirectory())fail("lifeStorage");
  return !!d;
};
export const parked=folder=>dir(folder)&&!!stat(join(folder,"parked"));
export function restoreSpace(folder){
  if(!parked(folder))fail();
  unlinkSync(join(folder,"parked"));
}

function inventory(folder,ref,erase){
  const files=[],dirs=[];
  const add=(path,metadata=false)=>{
    const s=stat(path);
    if(!s)return;
    if(metadata&&s.size>16384)fail("lifeStorage");
    files.push({path,ino:s.ino,birth:s.birthtimeMs,stamp:metadata?hash(readFileSync(path)):null});
  };
  if(dir(folder)){
    add(join(folder,"management-name.json"),true);
    if(erase)add(join(folder,"settings.json"),true);
    for(const group of [...(erase?["chatgpt"]:[]),"desktop",...(ref?[]:["console"])]){
      const parent=join(folder,group);
      if(!dir(parent))continue;
      const names=readdirSync(parent);
      if(names.some(n=>n!=="private.sqlite"&&n!=="private.sqlite-journal"))fail("lifeStorage");
      // Exclusive SQLite can retain its rollback journal until close. Never unlink it ourselves.
      if(names.includes("private.sqlite-journal"))stat(join(parent,"private.sqlite-journal"));
      if(names.length)add(join(parent,"private.sqlite"));
      dirs.push(parent);
    }
    if(ref){
      if(!ref.linked){
        if(!/^alex-[a-f0-9]{24}$/.test(ref.name))fail("lifeStorage");
        const receipt=join(folder,ref.name+".json");
        if(stat(receipt)){
          add(receipt,true);
          const row=JSON.parse(readFileSync(receipt,"utf8"));
          if(row.account!==ref.account||row.name!==ref.name||row.marker!==ref.marker)fail("lifeStorage");
        }else if(erase)fail("protectedBot");
      }
      add(join(folder,"target.json"),true);
    }
  }
  return {files,dirs};
}

function eraseKnown(folder,ref,erase,prior){
  const {files,dirs}=inventory(folder,ref,erase);
  if(hash({files,dirs})!==prior)fail("lifeChanged");
  // Configuration and optional authorizations first. The primary store/target
  // is last, leaving an identifiable instance on failures for a fresh preview.
  if(dirs.some(d=>info(join(d,"private.sqlite-journal"))))fail("lifeStorage");
  for(const file of files){
    const s=stat(file.path);
    if(!s||s.ino!==file.ino||s.birthtimeMs!==file.birth)fail();
    unlinkSync(file.path);
  }
  for(const path of dirs)try{if(dir(path)&&!readdirSync(path).length)rmdirSync(path)}catch{}
}

async function localInfo(runtime,saved){
  if(!saved)return runtime.values;
  if(runtime.db)return runtime.values||await runtime.db.get("connection");
  const store=openStore(privateFile(runtime.dir,false,"console"),true);
  try{return await store.get("connection")}finally{store.close()}
}

export function lifecycle(){
  let pending;
  return async function manage(space,bot,data,authorized){
    const r=space.runtime,folder=r.dir,action=data.action;
    if(!["toggle","remove","destroy"].includes(action)||data.from!==space.id||data.to!==space.id||
       !authorized()||r.job||r.checks.busy||r.cloud.tools.busy||bot.parked)fail();
    const apply=data.op==="confirmLife";
    const prior=pending;
    pending=null;
    if(apply&&(!prior||prior.ticket!==data.ticket||prior.space!==space||prior.action!==action||
      data.confirm!==prior.confirm||data.accept!==true||Date.now()>=prior.until))fail();
    const cloud=bot.cloud,erase=action==="destroy";
    if(cloud&&(r.values||bot.saved)||!cloud&&!bot.saved&&!r.values)fail();
    const reference=join(folder,"target.json");
    if(!!stat(reference)!==!!cloud)fail();
    let ref,remote,values;
    if(cloud){
      if(stat(reference).size>2048)fail("lifeStorage");
      ref=JSON.parse(readFileSync(reference,"utf8"));
      if(ref.name!==cloud)fail();
      if(action!=="remove"&&(ref.legacy||erase&&ref.linked))fail("protectedBot");
    }else{
      try{values=await localInfo(r,bot.saved)}catch{fail("lifeStorage")}
      if(!values?.instance||!values.wx&&!values.qq)fail("lifeStorage");
      if(action==="remove"&&!bot.saved)fail("lifeChanged");
    }
    const paths=inventory(folder,ref,erase);
    const digest=hash(paths);
    const stamp=hash([bot,ref,values?.instance,r.runId,values?.wx?.BINDING_ID,values?.qq?.appId,values?.qq?.pairCode,digest]);
    if(apply&&(stamp!==prior.stamp||!authorized()))fail();
    if(cloud&&action!=="remove"){
      try{remote=await r.cloud.lifecycle(action,apply?prior.remote:null,()=>authorized()&&Date.now()<prior.until&&hash(inventory(folder,ref,erase))===digest)}
      catch(e){if(e.reason)throw e;fail("lifeNetwork")}
    }
    if(!apply){
      const ticket=randomUUID(),confirm=erase?"删除 "+(cloud||String(values.instance).slice(-6)):"";
      const until=Date.now()+120000;
      if(!authorized())fail();
      pending={space,ticket,action,stamp,remote,until,confirm};
      return {ticket,action,confirm,until,label:bot.label,target:cloud||String(values.instance).slice(-8),
        account:remote?.account,cloud:!!cloud,server:r.remote,host:r.remote?hostname():undefined,saved:bot.saved,stopped:cloud?remote?.stopped:!r.running,
        wx:cloud?remote?true:null:!!values.wx,qq:cloud?remote?.qq:!!values.qq,
        hasLogin:paths.dirs.some(p=>p===join(folder,"chatgpt"))};
    }
    if(action==="toggle"){
      if(!cloud)await r.toggle();
      return {stopped:cloud?remote.stopped:!r.running};
    }
    try{
      if(!cloud&&r.running)await r.stop();
      await r.close();
      await space.plans.close();
      if(!cloud&&!erase){
        writeFileSync(join(folder,"parked"),"1",{flag:"wx",mode:0o600});
      }else eraseKnown(folder,ref,erase,digest);
    }catch{fail(cloud&&erase?"lifeRemoteDone":"lifePartial")}
    return {reset:true};
  };
}
