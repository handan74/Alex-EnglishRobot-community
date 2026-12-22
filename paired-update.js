// A paired server can update only itself. No local GitHub credential, URL or
// command is ever supplied by the peer. Keep the capability off the web page.
import {request} from "node:http";
import {randomBytes} from "node:crypto";
import {rank} from "./source-update.js";
import {personal} from "./release-info.js";
const fail=(reason="serverLost")=>{throw Object.assign(Error("Cannot verify server update"),{reason})};
const allowed=new Set(["releaseMissing","releaseAuth","releaseTemporary","releaseInvalid","releaseInstall","releaseNetwork","releaseLimit","updateBusy","serverMismatch"]);
const valid=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
export function updatePair(port=47821){
  let key,until,proposal;
  function clear(){key=until=proposal=undefined}
  function accept(value){
    if(!valid(value))fail();
    key=value;
    until=Date.now()+15*60*1000;
    proposal=null;
  }
  function active(){return !!key&&Date.now()<until}
  function issue(){
    accept(randomBytes(32).toString("hex"));
    return key;
  }
  function authorized(value){return active()&&value===key}
  async function call(op,confirm){
    if(!active())fail();
    const initial=key;
    const reply=await new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port,path:"/paired-update",method:"POST",agent:false,
        headers:{"Content-Type":"application/json","X-Alex-Tunnel":"1"},
        signal:AbortSignal.timeout(op==="install"?540000:32000)},res=>{
        res.on("error",reject);
        if(res.headers["content-type"]!=="application/json"){res.destroy();reject(Error());return}
        let body="";
        res.setEncoding("utf8");
        res.on("data",part=>{body+=part;if(body.length>8192)res.destroy(Error())});
        res.on("end",()=>{try{resolve(JSON.parse(body))}catch{reject(Error())}});
      });
      req.on("error",reject);
      req.end(JSON.stringify({op,confirm,key:initial,personal}));
    }).catch(()=>fail());
    if(!authorized(initial)||!reply)fail();
    if(reply.reason)fail(allowed.has(reply.reason)?reply.reason:"serverLost");
    if(reply.personal!==personal||rank(reply.current)<0n||reply.version!=null&&rank(reply.version)<0n)fail("serverMismatch");
    return {current:reply.current,version:reply.version};
  }
  async function execute({op,confirm}){
    const prior=proposal;
    proposal=null;
    if(op==="check"){
      const result=await call("check");
      if(result.version&&rank(result.version)<=rank(result.current))fail("serverMismatch");
      proposal=result;
      return result;
    }
    if(op!=="install"||!prior?.version||confirm!==prior.version)fail("serverMismatch");
    const done=await call("install",confirm);
    if(done.current!==confirm)fail("serverMismatch");
    return done;
  }
  return {clear,active,issue,authorized,accept,execute};
}
