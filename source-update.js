// The console controls updates. No public Worker route and no client-supplied URL or command.
import {createHash,createPublicKey,verify,randomUUID} from "node:crypto";
import {inflateRawSync} from "node:zlib";
import {mkdir,writeFile,readFile,rename,lstat,rm,mkdtemp} from "node:fs/promises";
import {join,dirname} from "node:path";
import {pathToFileURL} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {npmCommand} from "./cloud-tools.js";
import {version,repo,key,personal,mirror} from "./release-info.js";

const fail=reason=>{throw Object.assign(Error("Update unavailable"),{reason})};
const hash=data=>createHash("sha256").update(data).digest("hex").toUpperCase();
const pin=createPublicKey({key,format:"jwk"});
const asset="alex-update.json";
const base="https://github.com/"+repo+"/releases/download/v";
const zip=v=>"alex-community-"+v+".zip";
const api="https://api.github.com/repos/"+repo+"/releases?per_page=50";
// Capture the dedicated credential before npm, SSH or Wrangler can inherit it.
// A verified hot reload runs in the same process.
const tokenSlot=Symbol.for("alex.personal.release");
if(personal&&process.env.ALEX_PERSONAL_GITHUB_TOKEN){
  Object.defineProperty(process,tokenSlot,{value:process.env.ALEX_PERSONAL_GITHUB_TOKEN,configurable:true});
}
delete process.env.ALEX_PERSONAL_GITHUB_TOKEN;
const readSlot=Symbol.for("alex.personal.update.read");
if(personal&&/^[a-f0-9]{64}$/.test(process.env.ALEX_PERSONAL_UPDATE_TOKEN||"")){
  Object.defineProperty(process,readSlot,{value:process.env.ALEX_PERSONAL_UPDATE_TOKEN,configurable:true});
}
delete process.env.ALEX_PERSONAL_UPDATE_TOKEN;
const useMirror=()=>!personal||!!process[readSlot];
const privateAssets=api.split("?")[0]+"/assets/";
function address(list,v,name){
  if(!personal)return base+v+"/"+name;
  const rows=list.filter(r=>!r.draft&&r.tag_name==="v"+v);
  const files=rows.length===1&&rows[0].assets.filter(a=>a.name===name&&a.state==="uploaded");
  if(files.length!==1||!Number.isSafeInteger(files[0].id)||files[0].id<=0)fail("releaseInvalid");
  return privateAssets+files[0].id;
}
const hosts=new Set(["release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com"]);
export function rank(v){
  if(typeof v!=="string"||! /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(-rc\.[1-9]\d{0,4})?$/.test(v))return -1n;
  const [a,b,c,rc]=v.split(/\.|-rc\./);
  return [a,b,c,rc||100000].reduce((s,n)=>s*100001n+BigInt(n),0n);
}
const newer=(a,b)=>rank(b)>rank(a)&&(a.includes("-rc.")||!b.includes("-rc."));
async function bytes(url,limit,signal){
  for(let i=0;i<5;i++){
    const headers={"user-agent":"Alex-Community/"+version};
    const primary=url.startsWith(mirror);
    if(primary&&personal)headers.Authorization="Bearer "+process[readSlot];
    if(personal&&i===0&&(url===api||url.startsWith(privateAssets))){
      const token=process[tokenSlot];
      if(!token||!/^[A-Za-z0-9_.-]+$/.test(token))fail("releaseAuth");
      headers.Authorization="Bearer "+token;
      headers.Accept=url===api?"application/vnd.github+json":"application/octet-stream";
    }
    const response=await fetch(url,{redirect:"manual",signal,headers});
    if(primary&&response.status!==200){
      await response.body?.cancel();
      fail("releaseNetwork");
    }
    if(personal&&[401,403,404].includes(response.status))fail("releaseAuth");
    if(response.status===404)fail("releaseMissing");
    if([403,429].includes(response.status))fail("releaseLimit");
    if([301,302,303,307,308].includes(response.status)){
      await response.body?.cancel();
      const next=new URL(response.headers.get("location"),url);
      if(url===api||next.protocol!=="https:"||next.port||next.username||next.password||!hosts.has(next.hostname))fail("releaseInvalid");
      url=next.href;
      continue;
    }
    if(response.status!==200||!response.body)fail("releaseNetwork");
    let size=0;
    const chunks=[];
    for await(const chunk of response.body){
      if((size+=chunk.length)>limit)fail("releaseInvalid");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  fail("releaseInvalid");
}
export function verifyRelease(envelope,publicKey=pin){
  try{
    const {payload,signature}=JSON.parse(envelope);
    const raw=Buffer.from(payload,"base64");
    if(!verify("sha256",raw,publicKey,Buffer.from(signature,"base64")))fail("releaseInvalid");
    const info=JSON.parse(raw);
    if(info.product!=="alex-community-win-x64"||info.repo!==repo||rank(info.version)<0n||
       !Number.isSafeInteger(info.sourceSize)||info.sourceSize<1||info.sourceSize>16*1024*1024||
       !/^[A-F0-9]{64}$/.test(info.sourceSha256)||typeof info.notes!=="string"||!info.notes.trim()||info.notes.length>4000)fail("releaseInvalid");
    return info;
  }catch{fail("releaseInvalid")}
}
function timeout(signal,ms){
  const deadline=AbortSignal.timeout(ms);
  return signal?AbortSignal.any([signal,deadline]):deadline;
}
async function preferGitHub(signal,ms,github,fallback){
  if(!useMirror())return github(signal);
  try{return await github(timeout(signal,ms))}
  catch(e){
    signal?.throwIfAborted();
    if(e.reason==="releaseInvalid"||(!e.reason&&!(e instanceof TypeError)&&!["TimeoutError","AbortError"].includes(e.name)))throw e;
    try{return await fallback(signal)}
    catch(other){
      signal?.throwIfAborted();
      if(other.reason==="releaseInvalid")throw other;
      throw e;
    }
  }
}
export async function latest(current,signal){
  return preferGitHub(signal,9000,s=>gitLatest(current,s),async s=>{
    const path=current.includes("-rc.")?"latest.json":"stable.json";
    const envelope=(await bytes(mirror+path,48000,s)).toString("utf8");
    const info=verifyRelease(envelope);
    if(newer(current,info.version))return {info,envelope,mirrored:true};
    if(info.version===current)return null;
    fail("releaseNetwork");
  });
}
async function gitLatest(current,signal){
  const list=JSON.parse(await bytes(api,2097152,signal));
  let v,incomplete=false;
  for(const r of list){
    if(r.draft||!r.tag_name?.startsWith("v"))continue;
    const name=r.tag_name.slice(1);
    if(!newer(current,name)||r.prerelease&&!name.includes("-rc."))continue;
    const names=r.assets.filter(a=>a.state==="uploaded").map(a=>a.name);
    if(!names.includes(asset)||!names.includes(zip(name))){incomplete=true;continue}
    if(!v||rank(name)>rank(v))v=name;
  }
  if(!v){if(incomplete||!list.some(r=>!r.draft&&r.assets?.some(a=>a.name===asset&&a.state==="uploaded")))fail("releaseMissing");return null}
  const envelope=await bytes(address(list,v,asset),48000,signal);
  const info=verifyRelease(envelope);
  if(info.version!==v)fail("releaseInvalid");
  return {info,envelope,source:address(list,v,zip(v))};
}

// Only the deterministic, signed format emitted by release/zip.mjs is supported.
// Reject descriptors, links, executable hooks and paths outside a fresh directory.
export function unpack(data,info){
  if(data.length!==info.sourceSize||hash(data)!==info.sourceSha256)fail("releaseInvalid");
  const files=new Map(),seen=new Set();
  let offset=0,total=0;
  while(data.readUInt32LE(offset)===0x04034b50){
    const size=data.readUInt32LE(offset+18),plain=data.readUInt32LE(offset+22);
    const pos=offset+30,end=pos+data.readUInt16LE(offset+26);
    const full=data.toString("utf8",pos,end);
    const path=full.slice("alex-community/".length);
    if(!full.startsWith("alex-community/")||!/^[-a-zA-Z0-9_.]+(?:\/[-a-zA-Z0-9_.]+)*$/.test(path)||
      path.split("/").some(p=>p.endsWith(".")||/^(?:\.alex-local|node_modules|\.npmrc|\.env|\.git)$/i.test(p))||
      seen.has(path.toLowerCase())||data.readUInt16LE(offset+6)!==2048||data.readUInt16LE(offset+8)!==8||
      data.readUInt16LE(offset+28)!==0||files.size>=1500||(total+=plain)>64*1024*1024)fail("releaseInvalid");
    seen.add(path.toLowerCase());
    const file=inflateRawSync(data.subarray(end,end+size),{maxOutputLength:Math.max(plain,1)});
    if(file.length!==plain)fail("releaseInvalid");
    files.set(path,file);
    offset=end+size;
  }
  if(data.readUInt32LE(offset)!==0x02014b50||!files.has("preview.js")||!files.has("package-lock.json")||
     JSON.parse(files.get("package.json")).version!==info.version)fail("releaseInvalid");
  return files;
}
async function folder(root,create){
  const dir=join(root,".alex-local","releases");
  for(const p of [dirname(dir),dir]){
    if(create)await mkdir(p,{mode:0o700}).catch(e=>{if(e.code!=="EEXIST")throw e});
    if(!(await lstat(p)).isDirectory())fail("storage");
  }
  return dir;
}
async function install(dir){
  const run=promisify(execFile),options={cwd:dir,timeout:360000,windowsHide:true};
  const flags=["ci","--omit=dev","--ignore-scripts","--no-audit","--no-fund","--logs-max=0","--workspaces=false","--global=false"];
  await run(...npmCommand(dir,flags),options);
  await run(process.execPath,["dependencies.js"],options);
  await run(process.execPath,["--input-type=module","-e","await import('./preview.js')"],options);
}
export async function stage(root,offer,signal){
  const info=verifyRelease(offer.envelope);
  if(!newer(version,info.version))fail("releaseInvalid");
  const file=zip(info.version);
  const data=await preferGitHub(signal,30000,async s=>{
    const url=personal?(offer.source??address(JSON.parse(await bytes(api,2097152,s)),info.version,file)):base+info.version+"/"+file;
    if(personal&&(!url?.startsWith(privateAssets)||!/^\d+$/.test(url.slice(privateAssets.length))))fail("releaseInvalid");
    return bytes(url,info.sourceSize,s);
  },s=>bytes(mirror+"v"+info.version+"/"+file,info.sourceSize,s));
  const files=unpack(data,info);
  const parent=await folder(root,true);
  const dir=await mkdtemp(join(parent,"build-"));
  try{
    for(const [path,content] of files){
      await mkdir(dirname(join(dir,path)),{recursive:true,mode:0o700});
      await writeFile(join(dir,path),content,{flag:"wx",mode:0o600});
    }
    await writeFile(join(dir,".release.json"),offer.envelope,{flag:"wx",mode:0o600});
    await writeFile(join(dir,".release.zip"),data,{flag:"wx",mode:0o600});
    await install(dir);
    return {dir,version:info.version};
  }catch{
    await rm(dir,{recursive:true,force:true}).catch(()=>{});
    fail("releaseInstall");
  }
}
export async function active(root){
  let parent,name;
  try{
    parent=await folder(root,false);
    name=await readFile(join(parent,"active"),"utf8");
  }catch(e){if(e.code==="ENOENT")return;throw e}
  if(!/^build-[A-Za-z0-9_-]{6}$/.test(name))fail("storage");
  const dir=join(parent,name);
  if(!(await lstat(dir)).isDirectory())fail("storage");
  const info=verifyRelease(await readFile(join(dir,".release.json")));
  if(!newer(version,info.version))return;
  const files=unpack(await readFile(join(dir,".release.zip")),info);
  for(const [path,content] of files){
    const file=join(dir,path);
    if(!(await lstat(file)).isFile()||!content.equals(await readFile(file)))fail("releaseInvalid");
  }
  return dir;
}
export async function commit(root,dir){
  const parent=await folder(root,false);
  if(dirname(dir)!==parent)fail("storage");
  const pending=join(parent,randomUUID());
  await writeFile(pending,dir.slice(parent.length+1),{flag:"wx",mode:0o600});
  await rename(pending,join(parent,"active"));
}
export async function loadConsole(dir){
  const mod=await import(pathToFileURL(join(dir,"preview.js")));
  if(typeof mod.start!=="function")fail("releaseInvalid");
  return mod.start;
}
