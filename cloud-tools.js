import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {lstatSync,readFileSync,existsSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {promisify} from "node:util";

const run=promisify(execFile);
const flags=["install","--include=dev","--include=optional","--no-save","--ignore-scripts",
  "--no-audit","--no-fund","--no-progress","--logs-max=0","--workspaces=false","--global=false"];
const rejected=reason=>{throw Object.assign(Error("Deployment tools unavailable"),{reason})};

// Only the dependency files shipped in this release may drive the GUI installer.
function checkPackage(root){
  if(resolve(root)!==process.cwd())rejected("toolPackage");
  try{
    for(const [file,expected] of Object.entries({"package.json":"222f16885d3db4e5d2da615b3fedf8646488f9c55e888d51f0ce3f5bfc63cfb9","package-lock.json":"23b6639ac74774fc588368d01b0760f2301ee792a3aa65553c126e8558c3f2d4"})){
      const path=join(root,file);
      if(!lstatSync(path).isFile()||createHash("sha256").update(readFileSync(path,"utf8").replaceAll("\r\n","\n")).digest("hex")!==expected)rejected("toolPackage");
    }
    const modules=lstatSync(join(root,"node_modules"),{throwIfNoEntry:false});
    if(modules&&!modules.isDirectory())rejected("toolPackage");
    return JSON.parse(readFileSync(join(root,"package-lock.json"))).packages["node_modules/wrangler"].version;
  }catch{rejected("toolPackage")}
}

export function npmCommand(root,custom){
  const bin=dirname(process.execPath);
  const cli=[join(bin,"node_modules/npm/bin/npm-cli.js"),join(bin,"../lib/node_modules/npm/bin/npm-cli.js"),
    process.env.npm_execpath].find(p=>p&&p.endsWith("npm-cli.js")&&existsSync(p));
  const args=[...(custom||flags),"--prefix",root];
  if(cli)return [process.execPath,[cli,...args]];
  if(process.platform==="win32")rejected("toolNpm");
  return ["npm",args];
}

function reason(e){
  const text=[e.code,e.stderr].join(" ");
  if(e.reason==="toolNpm"||e.code==="ENOENT")return "toolNpm";
  if(/ENOSPC|EDQUOT/.test(text))return "toolSpace";
  if(/EPERM|EACCES|EROFS|EBUSY/.test(text))return "toolAccess";
  if(e.killed||/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONN|EHOST|ENET|CERT_|ENOTCACHED|E[45]\d\d/.test(text))return "toolNetwork";
  return "toolInstall";
}

// One task per console. Closing the dialog stops polling, never the install.
export function cloudTools(root,execute=run){
  const entry=join(root,"node_modules/wrangler/bin/wrangler.js");
  const options={cwd:root,windowsHide:true,shell:false,
    env:{...process.env,WRANGLER_SEND_METRICS:"false",WRANGLER_HIDE_BANNER:"true"}};
  let pending,state={phase:"missing"};
  async function verify(version){
    if(!existsSync(entry))return false;
    state={phase:"checking"};
    try{
      // A quiet parent process can suppress version output even on success.
      const env={...options.env,WRANGLER_LOG:"log",FORCE_COLOR:"0"};
      const {stdout}=await execute(process.execPath,[entry,"--version"],{...options,env,timeout:30000});
      return stdout.trim()===version;
    }catch{return false}
  }
  async function ensure(install,version){
    if(await verify(version))return {phase:"ready",version};
    if(!install)return existsSync(entry)?{phase:"failed",reason:"toolVerify"}:{phase:"missing"};
    state={phase:"installing"};
    // Incremental install keeps the running console's modules and the lockfile intact.
    await execute(...npmCommand(root),{...options,timeout:600000});
    return await verify(version)?{phase:"ready",version}:{phase:"failed",reason:"toolVerify"};
  }
  return {
    get busy(){return !!pending},
    wait(){return pending},
    status(op){
      if(!pending&&op!=="cloudProgress"){
        const version=checkPackage(root);
        state={phase:"checking"};
        pending=ensure(op==="cloudInstall",version)
          .then(result=>{state=result},e=>{state={phase:"failed",reason:reason(e)}})
          .finally(()=>{pending=null});
      }
      return state;
    }
  };
}
