import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import QRCode from "qrcode";
import {npmCommand} from "./cloud-tools.js";

const sdk="@tencent-connect/qqbot-connector",qr="qrcode-terminal";
const pkg={name:"alex-scan",private:true,dependencies:{[sdk]:"1.2.0",[qr]:"0.12.0"}};
const lock={lockfileVersion:3,packages:{
  "":pkg,
  ["node_modules/"+sdk]:{version:"1.2.0",dependencies:{[qr]:"^0.12"},integrity:"sha512-FAOUCvgxP4M9UiYbHrtVgJ7BavSlh1CHJPjeEQuTAkP9MZ91lX4yATqv6I/lB9yp15nVq+G2DaGSSJwQTSoSsA=="},
  ["node_modules/"+qr]:{version:"0.12.0",integrity:"sha512-EXtzRZmC+YGmGlDFbXKxQiMZNwCLEO6BANKXG4iCtSIM0yqc/pappSx3RIKr4r0uh5JsBckOXeKrB3Iz7mdQpQ=="}
}};
export async function installScanner(){
  const dir=await mkdtemp(join(tmpdir(),"alex-scan-"));
  try{
    await writeFile(join(dir,"package.json"),JSON.stringify(pkg));
    await writeFile(join(dir,"package-lock.json"),JSON.stringify(lock));
    const flags=["ci","--ignore-scripts","--no-audit","--no-fund","--logs-max=0","--registry=https://registry.npmjs.org/","--global=false"];
    await promisify(execFile)(...npmCommand(dir,flags),{cwd:dir,timeout:120000,windowsHide:true});
    return (await import(pathToFileURL(join(dir,"node_modules",sdk,"dist/esm/index.js")))).startQrConnect;
  }finally{await rm(dir,{recursive:true,force:true})}
}
export function scanner(install=installScanner){
  let job,loading;
  function cancel(){
    if(!job)return;
    const old=job;
    job=null;clearTimeout(old.timer);
    old.controller.abort();
    old.stop?.();
  }
  function status(id){
    if(!job||id!==job.id||job.failed)throw Object.assign(Error("Scan unavailable"),{reason:"scanFailed"});
    return {id,image:job.image,ready:!!job.account};
  }
  return {cancel,status,
    async start(){
      cancel();
      const j=job={id:crypto.randomUUID(),controller:new AbortController()};
      j.timer=setTimeout(cancel,8*60000);j.timer.unref();
      try{
        const startQrConnect=await (loading??=install());
        if(job!==j)return status(j.id);
        j.stop=startQrConnect({
          onSuccess:accounts=>{
            if(job!==j)return;
            const a=accounts?.[0];
            if(!a?.appId||!a.appSecret){j.failed=true;return}
            j.account={appId:String(a.appId),secret:a.appSecret};
            j.image=null;
          },
          onFailure:()=>{if(j===job&&!j.account)j.failed=true},
          onQrDisplayed:async url=>{
            try{
              if(new URL(url).origin!=="https://q.qq.com")throw Error();
              const image=await QRCode.toDataURL(url,{margin:3,width:248});
              if(job===j&&!j.account)j.image=image;
            }catch{j.failed=true}
          }
        },{displayQrCodeToConsole:false,signal:j.controller.signal});
      }catch{loading=null;j.failed=true}
      return status(j.id);
    },
    take(id){
      if(!status(id).ready)throw Object.assign(Error("Wait for confirmation"),{reason:"scanFailed"});
      const result=job.account;cancel();return result;
    }
  };
}
