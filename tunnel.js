import {spawn} from "node:child_process";
import {createServer,isIP} from "node:net";
import {join} from "node:path";
import {throughTunnel} from "./handoff.js";

const ssh=process.platform==="win32"?join(process.env.SystemRoot||"C:\\Windows","System32","OpenSSH","ssh.exe"):"/usr/bin/ssh";

export function sshArgs({host,user,port},interactive){
  if(typeof host!=="string"||host.length>253||(!isIP(host)&&
    !host.split(".").every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))||
    /[^a-z0-9.:-]/i.test(host)||typeof user!=="string"||!/^[a-z0-9_][a-z0-9_.-]{0,63}$/i.test(user)||
    !Number.isInteger(port)||port<1||port>65535)return;
  // No shell, remote commands, user-supplied flags, config hooks or agent forwarding.
  return ["-F","none","-N","-T","-a","-x","-o","ExitOnForwardFailure=yes","-o","ConnectTimeout=12",
    "-o","ServerAliveInterval=30","-o","ServerAliveCountMax=3","-o","StrictHostKeyChecking="+(interactive?"ask":"yes"),
    "-o","BatchMode="+(interactive?"no":"yes"),"-L","127.0.0.1:47821:127.0.0.1:47821",
    "-p",String(port),"-l",user,host];
}

async function freePort(){
  return new Promise(resolve=>{
    const test=createServer(socket=>socket.destroy());
    test.once("error",()=>resolve(false));
    test.listen(47821,"127.0.0.1",()=>test.close(()=>resolve(true)));
  });
}

export function localTunnel({takeTerminal,launch=spawn,available=freePort,probe=throughTunnel}={}){
  let current;
  function stop(){
    if(!current)return;
    const job=current;
    current=null;
    clearTimeout(job.timer);
    process.off("exit",stop);
    if(!job.exited)job.child?.kill();
  }
  async function action(data){
    const {op,id,channel}=data;
    if(op==="start"){
      const args=sshArgs(data,!!takeTerminal);
      if(!args||!["qq","wechat","update","manage"].includes(channel))return {reason:"sshInput"};
      if(current&&!current.exited)return {reason:"sshBusy"};
      stop();
      if(!await available()||current)return {reason:"sshBusy"};
      const job={id:crypto.randomUUID(),channel};
      const release=takeTerminal?.();
      function finish(e){
        if(job.exited)return;
        job.exited=e?.code==="ENOENT"?"sshMissing":"sshFailed";
        release?.();
        if(job.connected&&current===job)stop();
      }
      try{
        job.child=launch(ssh,args,{shell:false,windowsHide:!takeTerminal,stdio:takeTerminal?"inherit":"ignore",
          env:{...process.env,SSH_ASKPASS_REQUIRE:"never"}});
      }catch(e){finish(e);return {reason:job.exited}}
      current=job;
      process.once("exit",stop);
      job.child.once("error",finish);
      job.child.once("exit",()=>finish());
      job.timer=setTimeout(()=>{if(current===job)stop()},120000);
      job.timer.unref();
      return {id:job.id};
    }
    const job=current;
    if(!job||id!==job.id)return {reason:"sshFailed"};
    if(op==="stop"){stop();return {stopped:true}}
    if(op!=="check"||job.connected||job.checking)return {reason:"sshBusy"};
    if(job.exited)return {reason:job.exited};
    job.checking=true;
    try{
      const result=await probe({op:"begin",channel:job.channel});
      if(current!==job||job.exited)return {reason:job.exited||"sshFailed"};
      if(result.reason==="noTunnel")return {pending:true};
      if(result.reason){stop();return result}
      job.connected=true;
      clearTimeout(job.timer);
      job.timer=setTimeout(()=>{if(current===job)stop()},150000);
      job.timer.unref();
      job.pairId=result.id;
      return result;
    }finally{job.checking=false}
  }
  function keep(id){
    if(current?.pairId===id&&current?.connected)clearTimeout(current.timer);
  }
  return {action,stop,keep};
}
