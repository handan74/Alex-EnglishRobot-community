// One owner per channel. Each process uses an independent connection and store.
import {randomBytes} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {execFileSync} from "node:child_process";
import {lstatSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as wait} from "node:timers/promises";
import {ask,model,pair} from "./installer.js";
import {trustedOrigin} from "./wechat.js";
import {makeConfig,modelEndpoint} from "./config.js";
import {EnglishChat} from "./worker.js";
import {qqAccount} from "./qq-account.js";
import {qqConfig} from "./qq.js";

export function info(path){
  try{return lstatSync(path)}catch(e){if(e.code!=="ENOENT")throw e}
}
export function privateFile(folder,create,channel){
  const dir=join(folder,channel),path=join(dir,"private.sqlite");
  const fresh=!info(dir);
  if(fresh){
    if(!create)throw Error("Missing directory");
    mkdirSync(dir,{mode:0o700});
  }
  const d=info(dir);
  if(!d.isDirectory())throw Error("Invalid directory");
  const f=info(path);
  if(f&&(!f.isFile()||f.nlink!==1))throw Error("Invalid storage");
  if(process.platform==="win32"){
    // Apply the ACL before creating any files. Never modify an existing ACL.
    const code=[
      "$ErrorActionPreference='Stop'",
      "$sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User",
      "$dir=$env:ALEX_HOST_PATH",
      "$acl=[IO.Directory]::GetAccessControl($dir)",
      ...(fresh?[
        "$acl.SetAccessRuleProtection($true,$false)",
        "$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))",
        "[IO.Directory]::SetAccessControl($dir,$acl)"
      ]:[]),
      "foreach($item in @($dir)+[IO.Directory]::GetFiles($dir)){",
      "$access=if($item -eq $dir){[IO.Directory]::GetAccessControl($dir)}else{[IO.File]::GetAccessControl($item)}",
      "$rules=$access.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])",
      "if(!$rules.Count){throw 'ACL'}",
      "foreach($rule in $rules){if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -ne $sid.Value){throw 'ACL'}}",
      "}"
    ].join("\n");
    execFileSync(join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),
      ["-NoProfile","-NonInteractive","-Command",code],{env:{...process.env,ALEX_HOST_PATH:dir},stdio:"ignore",windowsHide:true});
  }else if([d,f].some(s=>s&&(s.uid!==process.getuid()||(s.mode&0o077))))throw Error("Private permissions required");
  if(!f){
    if(!create)throw Error("Missing saved connection");
    writeFileSync(path,"",{flag:"wx",mode:0o600});
  }
  return path;
}

export function openStore(path=":memory:",existing=false){
  const db=new DatabaseSync(path);
  try{
    if(existing&&!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kv'").get())throw Error("Unrecognized storage");
    db.exec("PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL); COMMIT");
    const read=db.prepare("SELECT v FROM kv WHERE k=?");
    const put=db.prepare("INSERT OR REPLACE INTO kv VALUES(?,?)");
    const del=db.prepare("DELETE FROM kv WHERE k=?");
    // Async work runs on the journal queue. Savepoints allow nested archive edits.
    const storage={
      sql:{exec(sql,...args){return db.prepare(sql).all(...args.map(x=>typeof x==="boolean"?Number(x):x??null))}},
      transactionSync(task){
        db.exec("SAVEPOINT alex_sync");
        try{
          const out=task();
          if(out?.then)throw Error("Use an async transaction");
          db.exec("RELEASE alex_sync");
          return out;
        }catch(error){db.exec("ROLLBACK TO alex_sync; RELEASE alex_sync");throw error}
      },
      async getAlarm(){return storage.next??null},
      async get(k){const row=read.get(k);return row&&JSON.parse(row.v)},
      async put(k,v){put.run(k,JSON.stringify(v))},
      async delete(k){return !!del.run(k).changes},
      async transaction(task){
        db.exec("BEGIN");
        try{const out=await task(storage);db.exec("COMMIT");return out}
        catch(e){db.exec("ROLLBACK");throw e}
      },
      async setAlarm(at){storage.next=at},
      close(){db.close()}
    };
    return storage;
  }catch(e){db.close();throw e}
}

function environment(values,settings,qq){
  const {API_BASE,API_KEY,MODEL,OWNER,WX_TOKEN,WX_ORIGIN,BINDING_ID}=values;
  if(![API_BASE,API_KEY,MODEL].every(v=>typeof v==="string"&&v.trim())||modelEndpoint(API_BASE)!==API_BASE)throw Error("Invalid model");
  const env={...makeConfig(settings).vars,API_BASE,API_KEY,MODEL,ALEX_HOST:"node"};
  if(qq){
    if(!qqConfig(values.QQ_CONFIG))throw Error("Missing QQ connection");
    return {...env,QQ_CONFIG:values.QQ_CONFIG};
  }
  if(![OWNER,WX_TOKEN,WX_ORIGIN,BINDING_ID].every(v=>typeof v==="string"&&v.trim())||trustedOrigin(WX_ORIGIN)!==WX_ORIGIN)throw Error("Invalid binding");
  return {...env,OWNER,WX_TOKEN,WX_ORIGIN,BINDING_ID};
}

export async function prepare(root,{qq=false,resume=false,prompt=ask,provider=model,bind=pair}={}){
  const channel=qq?"qq":"wechat",label=qq?"QQ":"微信";
  const folder=join(root,".alex-local");
  const parent=info(folder);
  if(parent&&!parent.isDirectory())throw Error("Unexpected location");
  if(info(join(folder,"target.json"))||info(join(folder,"console")))throw Error("Use a separate installation");
  const file=join(folder,"settings.json");
  if(info(file)&&!info(file).isFile())throw Error("Unexpected settings");
  const settings=info(file)?JSON.parse(readFileSync(file,"utf8")):{};
  if(!settings||Object.keys(settings).some(k=>!["nickname","style","level"].includes(k)))throw Error("Unsupported settings");
  makeConfig(settings);
  const saved=info(join(folder,channel,"private.sqlite"));
  if(resume&&!saved)throw Error("No saved connection");
  let persist=!!saved;
  if(!saved){
    console.log(label+" 文字版 · 请用独立账号或机器人测试，避免影响已有连接。");
    console.log("临时运行退出后需重新连接。常驻会将模型密钥、"+label+" 凭据和投递状态以未加密形式保存在 .alex-local/"+channel+"，仅限当前系统用户。");
    const answer=await prompt("回车临时运行，输入 SAVE 同意常驻保存，其他输入退出 ");
    if(answer!==""&&answer!=="SAVE")return;
    persist=answer==="SAVE";
  }
  if(persist&&!parent)mkdirSync(folder,{mode:0o700,recursive:true});
  let storage=openStore(persist?privateFile(folder,!saved,channel):undefined);
  try{
    let values=await storage.get("connection");
    const first=!values;
    if(saved&&!values){
      if(resume)throw Error("Incomplete connection");
      const answer=await prompt("上次安装未完成。回车临时运行，输入 SAVE 继续并以未加密形式保存密钥和绑定，其他输入退出 ");
      if(answer!=="SAVE"){
        storage.close();
        if(answer!=="")return;
        persist=false;
        storage=openStore();
      }
    }
    if(!values){
      const credentials=await provider(prompt);
      if(qq)values={...credentials,QQ_CONFIG:JSON.stringify(await qqAccount(prompt))};
      else{
        console.log("请用本人微信扫码。不要分享二维码或配对码。");
        values={...credentials,...await bind()};
      }
    }
    const env=environment(values,settings,qq);
    let code;
    if(qq){
      const config=qqConfig(env.QQ_CONFIG);
      const state=await storage.get("qq:"+config.appId);
      if(!config.owner && !(state?.owner && state.pairId===config.pairCode)){
        if(resume)throw Error("Interactive pairing required");
        if(!first){
          config.pairCode=randomBytes(12).toString("hex");
          config.expires=Date.now()+30*60000;
          values.QQ_CONFIG=env.QQ_CONFIG=JSON.stringify(config);
        }
        code=config.pairCode;
      }
    }
    if(persist&&(first||code))await storage.put("connection",values);
    if(code)console.log("请在 30 分钟内私聊自己的 QQ 机器人，发送以下一次性指令。请勿转发或分享终端输出。\n/pair "+code);
    const pending=new Set();
    const waitUntil=task=>{
      pending.add(task);
      task.then(()=>pending.delete(task),()=>pending.delete(task));
    };
    return {chat:new EnglishChat({storage,waitUntil},env),storage,persist,pending};
  }catch(e){storage.close();throw e}
}

export async function serve({chat,storage,persist,pending},signal){
  console.log(persist?"常驻模式 · 使用本机未加密凭据。":"临时模式 · 退出即清除本次连接。");
  console.log("正在连接。请在"+(chat.qq?" QQ ":"微信")+"私聊发送 /status 验证。保持设备和本窗口运行，按 Ctrl+C 停止。");
  try{
    while(!signal.aborted){
      if(chat.qq)chat.qq.tick();
      else await chat.alarm();
      if(signal.aborted)break;
      await wait(chat.qq?60000:Math.max(100,storage.next-Date.now()),undefined,{signal}).catch(e=>{if(!signal.aborted)throw e});
    }
  }finally{
    try{
      if(chat.qq){
        await chat.qq.shutdown();
        await Promise.allSettled(pending);
      }
    }finally{storage.close()}
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!process.argv.includes("--legacy")){console.error("Use npm start for the unified console. To access an existing text-only installation, pass --legacy.");process.exit(1)}
  try{
    const session=await prepare(fileURLToPath(new URL(".",import.meta.url)),{qq:process.argv.includes("--qq"),resume:process.argv.includes("--resume")});
    if(session){
      const controller=new AbortController();
      const stop=()=>{console.log("正在结束收信，等待本轮完成…");controller.abort()};
      process.once("SIGINT",stop);
      process.once("SIGTERM",stop);
      await serve(session,controller.signal);
    }
  }catch{
    console.error("启动或运行中断。首次接入或配对未完成时请用 npm run "+(process.argv.includes("--qq")?"qq":"wechat")+"。请核对独立目录、文件权限、模型和平台授权，确认没有其他进程占用本次绑定。");
    process.exitCode=1;
  }
}
