// This process only speaks to the parent over private, redirected pipes.
import {createInterface} from "node:readline";
import {spawn} from "node:child_process";
import {accessSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {start} from "./preview.js";

const sshOptions={
  takeTerminal:()=>()=>{},
  // Give system OpenSSH its own visible console for fingerprint and password prompts.
  launch:(path,args,options)=>{
    accessSync(path);
    const helper=fileURLToPath(new URL("../SshConsole.exe",import.meta.url));
    if(args.at(-5)!=="-p"||args.at(-3)!=="-l")throw Error("Unexpected SSH arguments");
    return spawn(helper,[args.at(-1),args.at(-2),args.at(-4)],{...options,stdio:"ignore",windowsHide:false});
  }
};
let service,closing=false;
async function shutdown(){
  if(closing)return;
  closing=true;
  const timer=setTimeout(()=>process.exit(1),14000);
  if(service){
    const {server,runtime}=service;
    server.close();
    server.closeAllConnections();
    await runtime.exclusive(async()=>{await runtime.close();await runtime.plans.close()});
  }
  clearTimeout(timer);
  process.exit(0);
}
const input=createInterface({input:process.stdin});
input.on("close",shutdown);
input.on("line",async line=>{
  if(line==="stop")return shutdown();
  if(line==="start"&&!service&&!closing){
    service=await start(undefined,{sshOptions});
    if(!closing)process.stdout.write(service.authorize()+"\n");
  }else if(line==="paired"&&service&&!closing){
    if(service.hasPair())process.stdout.write(service.authorize()+"\n");
  }else if(line==="home"&&service&&!closing){
    service.detach();
    process.stdout.write(service.authorize()+"\n");
  }
});
