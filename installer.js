import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { execFile } from "node:child_process";
import { mkdir, rename, writeFile, readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import QRCode from "qrcode";
import { wechat, loginOrigin, trustedOrigin } from "./wechat.js";
import { generate } from "./worker.js";
async function ask(prompt, secret = false) {
  if (secret && !process.stdin.isTTY) throw new Error("请用本机终端执行向导。");
  const output = secret ? new Writable({ write(chunk, encoding, done) { done(); } }) : process.stdout;
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  try {
    if (secret) {
      process.stdout.write(prompt);
      const value = await rl.question("");
      process.stdout.write("\n");
      return value.trim();
    }
    return (await rl.question(prompt)).trim();
  } finally {
    rl.close();
  }
}

async function pair() {
  let origin = loginOrigin;
  const qr = await wechat(origin, "get_bot_qrcode?bot_type=3", { local_token_list: [] });
  if (!qr.qrcode || !qr.qrcode_img_content) throw new Error("未能获取绑定二维码。");
  console.log("请用自己的微信扫码，同意绑定。若二维码换行，可把窗口放大后重新运行。");
  console.log(await QRCode.toString(qr.qrcode_img_content, { type: "utf8", margin: 2, errorCorrectionLevel: "L" }));
  const deadline = Date.now() + 480000;
  let pin = "";
  while (Date.now() < deadline) {
    const query = new URLSearchParams({ qrcode: qr.qrcode });
    if (pin) query.set("verify_code", pin);
    let result;
    try {
      result = await wechat(origin, "get_qrcode_status?" + query, null, null, 35000);
    } catch (err) {
      if (err.name === "TimeoutError") continue;
      throw err;
    }
    if (result.status === "confirmed") {
      if (!result.bot_token || !result.ilink_user_id) throw new Error("缺少个人绑定凭据，请重新扫码。");
      return {
        OWNER: result.ilink_user_id, WX_TOKEN: result.bot_token,
        WX_ORIGIN: trustedOrigin(result.baseurl || origin), BINDING_ID: crypto.randomUUID()
      };
    }
    if (result.status === "scaned_but_redirect") {
      origin = trustedOrigin("https://" + result.redirect_host);
    } else if (result.status?.includes("need_verifycode")) {
      pin = await ask("输入微信显示的配对数字（隐藏输入） ", true);
    } else if (result.status === "scaned") {
      pin = "";
    } else if (result.status !== "wait") {
      throw new Error("二维码已失效或已经绑定，请检查微信插件并重新运行向导。");
    }
    await wait(1000);
  }
  throw new Error("绑定超时，请重试。");
}

import { makeConfig, modelEndpoint, validateTarget } from "./config.js";
import { version as releaseVersion } from "./release-info.js";
import { existsSync } from "node:fs";
import { listModels } from "./models.js";
export { ask, model, pair };
process.env.WRANGLER_HIDE_BANNER="true";
process.env.WRANGLER_SEND_METRICS="false";
const local=".alex-local",file=join(local,"target.json");
const read=async path=>JSON.parse(await readFile(path,"utf8"));
export function run(args,input,account) {
  return new Promise((resolve,reject)=>{
    const child=execFile(process.execPath,["node_modules/wrangler/bin/wrangler.js",...args],
      {env:{...process.env,...(account?{CLOUDFLARE_ACCOUNT_ID:account}:{}),WRANGLER_WRITE_LOGS:"false",WRANGLER_LOG_SANITIZE:"true"},encoding:"utf8",timeout:240000,windowsHide:true,maxBuffer:2097152},
      (error,stdout)=>error?reject(Error("Cloudflare command failed")):resolve(stdout));
    child.stdin.on("error",()=>{});
    child.stdin.end(input);
  });
}
export async function accounts(){
  const who=JSON.parse(await run(["whoami","--json"]));
  if(!who.loggedIn || !who.accounts?.length)throw Error("Login required");
  return who.accounts;
}
export async function checkedTarget(record=file){
  const saved=await read(record);
  if(saved?.linked)throw Error("Use the management console for linked deployments");
  const target=validateTarget(saved,await accounts());
  process.env.CLOUDFLARE_ACCOUNT_ID=target.account;
  const secrets=JSON.parse(await run(["secret","list","--name",target.name,"--format","json"])).map(s=>s.name);
  validateTarget(target,[{id:target.account}],secrets);
  return {target,secrets};
}

async function model(ask){
  const API_BASE=modelEndpoint(await ask("模型服务 HTTPS 根路径，含版本路径，如 /v1 "));
  console.log("密钥和消息将交给 "+API_BASE+"。测试会发送 Hi，可能产生费用。");
  if(await ask("确认可信且同意测试，输入 YES ")!=="YES")throw Error("Cancelled");
  const API_KEY=await ask("API Key（隐藏输入） ",true);
  if(!API_KEY)throw Error("Missing API key");
  const visible=await listModels(API_BASE,API_KEY).catch(()=>[]);
  if(visible.length)console.log("模型候选",visible.slice(0,30).join(", "));
  const MODEL=await ask("输入聊天模型 ID ");
  if(!MODEL)throw Error("Missing model");
  const env={API_BASE,API_KEY,MODEL};
  await generate(env,[],"Hi");
  console.log("已收到模型回复。");
  return env;
}

export async function deploy(target,config,secrets){
  const path=".alex-deploy-"+crypto.randomUUID()+".json";
  const tmp=await mkdtemp(join(tmpdir(),"alex-install-"));
  try {
    await writeFile(path,JSON.stringify({...config,name:target.name}),{mode:0o600,flag:"wx"});
    const args=["deploy","--config",path,"--name",target.name,"--keep-vars","--tag","alex-"+releaseVersion];
    if(secrets){
      const secretFile=join(tmp,"secrets.json");
      await writeFile(secretFile,JSON.stringify(secrets),{mode:0o600,flag:"wx"});
      args.push("--secrets-file",secretFile);
    }
    await run(args);
  }finally{
    await rm(path,{force:true});
    await rm(tmp,{recursive:true,force:true});
  }
}

export async function main(action,prompt=ask){
  if(action==="test")return model(prompt);
  if(!["install","replace","upgrade","model"].includes(action))throw Error("Invalid command");
  if(action==="install"&&["wechat","qq","console"].some(channel=>existsSync(join(local,channel))))
    throw Error("Use a separate directory for Cloudflare");
  const settings=await read(join(local,"settings.json")).catch(err=>{if(err.code==="ENOENT" && action==="install")return {};throw err});
  const config=makeConfig(settings);
  const current=await read(file).catch(err=>{if(err.code==="ENOENT")return null;throw err});
  if(action==="install"&&!current&&existsSync(local)){
    const {readdir}=await import("node:fs/promises");
    if((await readdir(local)).some(n=>/^alex-[a-f0-9]{24}\.json$/.test(n)))throw Error("Check incomplete deployments in the console first");
  }
  if(action==="install" && current){
    console.log("已有安装记录。升级请使用 npm run upgrade。");
    throw Error("Already installed");
  }
  if(action!=="install" && !current)throw Error("Missing target");
  const fresh=action==="install"||action==="replace";
  let target;
  if(action==="replace"){
    await checkedTarget();
    console.log("将新建独立 Worker。请先备份并停用旧机器人的收信与定时任务。旧空间不会随新绑定迁移。");
    if(await prompt("输入 REPLACE "+current.name+" 确认 ")!=="REPLACE "+current.name)return;
  }
  if(fresh){
    const entries=await accounts();
    entries.forEach((a,i)=>console.log(i+1,a.name));
    const account=entries[Number(await prompt("Cloudflare 账号序号 "))-1]?.id;
    const id=()=>crypto.randomUUID().replaceAll("-","").slice(0,24);
    target=validateTarget({account,name:"alex-"+id(),marker:"INSTALL_"+id().toUpperCase()},entries);
    process.env.CLOUDFLARE_ACCOUNT_ID=target.account;
  }else target=(await checkedTarget()).target;
  console.log("目标",target.name,"配置",config.vars,"Workers AI",!!config.ai);
  if(await prompt("输入目标 Worker 名确认部署 "+target.name+" ")!==target.name)return;
  const secrets=fresh||action==="model"?await model(prompt):undefined;
  if(fresh){
    await mkdir(local,{recursive:true});
    await writeFile(join(local,"settings.json"),JSON.stringify(settings,null,2)+"\n",{flag:"wx",mode:0o600})
      .catch(err=>{if(err.code!=="EEXIST")throw err});
    console.log("仅绑定本人微信。首次安装默认只开英文文字对话。请保管本地安装记录。");
    Object.assign(secrets,await pair(),{[target.marker]:"installed"});
    await writeFile(join(local,target.name+".json"),JSON.stringify(target),{mode:0o600,flag:"wx"});
  }
  await deploy(target,config,secrets);
  if(fresh){
    const staged=join(local,"new-"+target.name+".json");
    await writeFile(staged,JSON.stringify(target),{mode:0o600,flag:"wx"});
    await rename(staged,file);
  }
  console.log("部署完成。私聊发送 /status 检查。");
}

export function reportFailure(){
  console.error("操作未完成。请核对配置、登录状态、目标记录和权限。若部署中断，请先核对远端状态，切勿直接重绑。");
  process.exitCode=1;
}
