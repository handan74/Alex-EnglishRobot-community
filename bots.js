import {join} from "node:path";
import {lstatSync,readFileSync,readdirSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {lifecycle,parked,restoreSpace} from "./lifecycle.js";
import {Runtime} from "./console.js";
import {ChatGPT} from "./chatgpt.js";

const info=p=>lstatSync(p,{throwIfNoEntry:false});
const valid=id=>typeof id==="string"&&/^[a-f0-9]{32}$/.test(id);
const reject=()=>{throw Object.assign(Error("Invalid robot space"),{reason:"storage"})};
function validLabel(value){
  return typeof value==="string"&&value.length<=32&&value===value.trim()&&
    !/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(value)&&(!value||/[^\s\p{Cf}]/u.test(value));
}
function readLabel(dir){
  const file=join(dir,"management-name.json");
  try{
    const stat=info(file);
    if(stat?.isFile()&&stat.size<=512){
      const value=JSON.parse(readFileSync(file,"utf8"));
      if(validLabel(value))return value;
    }
  }catch{} // Optional display metadata must not block a configured robot.
  return "";
}
function directory(path){
  const stat=info(path);
  if(stat&&!stat.isDirectory())reject();
  return !!stat;
}

// The original installation never moves. Only the server chooses new paths.
// A draft has no files until the user saves settings, binds a cloud deployment
// or explicitly chooses persistent local storage.
export function robotSpaces(root,remote,code){
  const base=join(root,".alex-local"),bots=join(base,"bots"),pointer=join(base,"selected-bot");
  const live=new Map();
  let manage=lifecycle();
  function folder(id){
    if(id==="main")return root;
    if(!valid(id))reject();
    directory(base);directory(bots);
    const path=join(bots,id);
    directory(path);directory(join(path,".alex-local"));
    return path;
  }
  function ids(){
    const saved=directory(base)&&directory(bots)?readdirSync(bots,{withFileTypes:true})
      .filter(e=>e.isDirectory()&&valid(e.name)).map(e=>e.name):[];
    return [...new Set(["main",...saved,...live.keys()])];
  }
  function open(id){
    const dir=folder(id);
    if(!live.has(id)){
      const plans=new ChatGPT(dir);
      live.set(id,{id,dir,plans,runtime:new Runtime(dir,plans,remote,code)});
    }
    return live.get(id);
  }
  let first="main";
  if(directory(base)&&info(pointer)?.isFile()&&info(pointer).size===32){
    const id=readFileSync(pointer,"utf8");
    if(valid(id)&&ids().includes(id))first=id;
  }
  const empty=()=>randomUUID().replaceAll("-","");
  const removed=directory(base)&&info(pointer)?.isFile()&&info(pointer).size===5&&readFileSync(pointer,"utf8")==="empty";
  if(removed||parked(join(folder(first),".alex-local")))first=empty();
  let current=open(first);
  function remember(space){
    if(space!==current||!directory(base))return;
    const previous=info(pointer);
    if(previous&&!previous.isFile())reject();
    if(space.id==="main"){
      if(previous)unlinkSync(pointer);
      return;
    }
    if(!info(join(space.runtime.dir,"target.json"))&&!space.runtime.saved())return;
    if(previous?.size===32&&readFileSync(pointer,"utf8")===space.id)return;
    const tmp=pointer+"-"+randomUUID();
    writeFileSync(tmp,space.id,{flag:"wx",mode:0o600});
    renameSync(tmp,pointer);
  }
  function describe(id){
    const dir=join(folder(id),".alex-local");
    const runtime=live.get(id)?.runtime;
    const target=runtime?.cloud.summary()?.target;
    const ref=join(dir,"target.json");
    let cloud=target;
    if(!cloud&&info(ref)?.isFile()&&info(ref).size<=2048){
      try{const name=JSON.parse(readFileSync(ref,"utf8")).name;
        if(typeof name==="string"&&/^[a-z0-9-]{1,63}$/.test(name))cloud=name;
      }catch{}
    }
    const saved=directory(join(dir,"console"))&&!!info(join(dir,"console","private.sqlite"));
    const label=cloud||saved?readLabel(dir):live.get(id)?.temporaryLabel||"";
    return {id,cloud,saved,parked:saved&&parked(dir),active:!!runtime?.values,running:!!runtime?.running,label};
  }
  function rename({from,to,label}){
    if(current.id!==from||!ids().includes(to))reject();
    if(!validLabel(label))throw Object.assign(Error("Invalid management name"),{reason:"botLabel"});
    const bot=describe(to);
    if(!bot.cloud&&!bot.saved){
      if(!bot.active)reject();
      live.get(to).temporaryLabel=label;
      return;
    }
    const dir=join(folder(to),".alex-local");
    if(!directory(dir))reject();
    const file=join(dir,"management-name.json"),previous=info(file);
    if(previous&&!previous.isFile())reject();
    if(!label){
      if(previous)unlinkSync(file);
      return;
    }
    const tmp=file+"-"+randomUUID();
    writeFileSync(tmp,JSON.stringify(label),{flag:"wx",mode:0o600});
    try{renameSync(tmp,file)}finally{if(info(tmp))unlinkSync(tmp)}
  }
  return {
    invalidate(){manage=lifecycle()},
    get current(){return current},
    get background(){return [...live.values()].some(s=>s!==current&&(s.runtime.running||s.runtime.values&&!s.runtime.persist))},
    list:()=>ids().map(describe).filter(b=>b.id===current.id||b.active||b.cloud||b.saved),
    async manage(data,authorized){
      const prev=current;
      if(!authorized()||data.from!==prev.id||data.to!==prev.id)reject();
      const bot=describe(prev.id);
      const result=await manage(prev,bot,data,authorized);
      if(result.reset){
        live.delete(prev.id);
        // Never let an unattended resume jump to another saved identity.
        const main=describe("main");
        current=open(!main.saved&&!main.cloud&&!main.active?"main":empty());
        if(directory(base)){
          const tmp=pointer+"-"+randomUUID();
          writeFileSync(tmp,"empty",{mode:0o600,flag:"wx"});
          try{renameSync(tmp,pointer)}finally{if(info(tmp))unlinkSync(tmp)}
        }
      }
      return result;
    },
    rename,
    remember,
    select(data){
      if(data.from!==current.id)reject();
      let id=data.to;
      if(data.op==="create"){
        const old=describe(current.id);
        if(!old.cloud&&!old.saved&&!old.active)reject();
        id=randomUUID().replaceAll("-","");
      }else if(data.op==="restore"&&ids().includes(id)&&describe(id).parked){
        restoreSpace(join(folder(id),".alex-local"));
      }else if(data.op!=="select"||!ids().includes(id)||describe(id).parked)reject();
      manage=lifecycle();
      const prev=current,next=open(id);
      if(prev===next)reject();
      current=next;
      try{remember(next)}catch(e){current=prev;throw e}
      prev.runtime.settingsSession=prev.runtime.approval=null;
      prev.runtime.checks.clear();
      prev.runtime.cloud.clear();
      prev.runtime.scanner.cancel();
      if(prev.id!=="main"&&!prev.runtime.values&&!directory(prev.dir)){
        live.delete(prev.id);
        prev.plans.close().catch(()=>{});
      }
    },
    close:()=>Promise.all([...live.values()].map(({runtime,plans})=>runtime.exclusive(async()=>{
      await runtime.close();await plans.close();
    })))
  };
}
