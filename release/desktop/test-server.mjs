// Run from the workspace root after signing the local candidate. No real login or network.
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {execFileSync} from "node:child_process";
const version="1.0.0",prior="0.6.3-rc.26";
const bundle="alex-community-"+version+".zip";
const temp=mkdtempSync(resolve("dist/desktop-build/server-test-"));
const root=join(temp,"alex-community");
const manifest=readFileSync("dist/updates/v"+version+"/alex-update.json");
const archive=readFileSync("dist/"+bundle);
execFileSync("tar",["-xf",resolve("dist",bundle),"-C",temp]);
const info=join(root,"release-info.js");
writeFileSync(info,readFileSync(info,"utf8").replace(version,prior));
mkdirSync(join(root,".alex-local"));
const saved=join(root,".alex-local","settings.json");
writeFileSync(saved,JSON.stringify({nickname:"Ellie"}));
process.chdir(root);
const {npmCommand}=await import(pathToFileURL(join(root,"cloud-tools.js")));
process.env.npm_config_offline="true";
execFileSync(...npmCommand(root,["ci","--ignore-scripts","--omit=dev","--no-audit","--no-fund"]),{windowsHide:true});
process.env.ALEX_PERSONAL_GITHUB_TOKEN="test-server";
process.env.ALEX_PERSONAL_UPDATE_TOKEN="a".repeat(64);
const {mirror}=await import(pathToFileURL(info));
const {personal}=await import(pathToFileURL(info));
const {managed}=await import(pathToFileURL(join(root,"preview.js")));
const local=globalThis.fetch;
let altered=false;
globalThis.fetch=async (url,opts)=>{
  assert.equal(opts.redirect,"manual");
  if(url.startsWith(mirror)){
    assert.equal(opts.headers.Authorization,personal?"Bearer "+"a".repeat(64):undefined);
    assert.ok(!process.argv.includes("--paired"),"healthy GitHub must not contact the mirror");
    if(url===mirror+"latest.json")return new Response(manifest);
    assert.equal(url,mirror+"v"+version+"/"+bundle);
    return new Response(altered?archive.subarray(1):archive);
  }
  assert.equal(opts.headers.Authorization,personal&&url.startsWith("https://api.github.com/")?"Bearer test-server":undefined);
  if(!process.argv.includes("--paired"))return new Response(null,{status:503});
  if(url.includes("?per_page="))return Response.json([{tag_name:"v"+version,prerelease:version.includes("-rc."),assets:["alex-update.json",bundle].map((name,i)=>({name,id:i+10,state:"uploaded"}))}]);
  if(url.endsWith("/assets/10"))return Response.redirect("https://release-assets.githubusercontent.com/alex-update.json");
  if(url.endsWith("/assets/11"))return Response.redirect("https://release-assets.githubusercontent.com/"+bundle);
  if(url.endsWith("alex-update.json"))return new Response(manifest);
  assert.ok(url.endsWith(bundle));
  return new Response(altered?archive.subarray(1):archive);
};
const options={remote:true,port:0,terminal:()=>{}};
let live=await managed(root,options);
const origin=live().origin;
let nonce,admin;
async function post(path,data={},expect=200){
  const r=await local(origin+"/"+path,{method:"POST",headers:{"content-type":"application/json","x-preview":nonce,"x-admin":admin||"",origin},body:JSON.stringify(data)});
  const out=await r.json();
  assert.equal(r.status,expect,JSON.stringify(out));
  return out;
}
async function login(ticket){
  const html=await (await local(origin)).text();
  nonce=html.match(/nonce="([a-f0-9]+)"/)[1];
  admin=(await post("authorize",{ticket})).admin;
  const config=await post("init");
  assert.equal(config.saved.nickname,"Ellie");
  return config.version;
}
try{
  assert.equal(await login(live().authorize().split("#")[1]),prior);
  const proposal=await post("updates",{op:"check"});
  assert.equal(proposal.version,version);
  assert.ok(proposal.notes.trim());
  const install={op:"install",confirm:version,consent:true};
  await post("updates",{...install,confirm:"wrong"},400);
  altered=true;
  assert.equal((await post("updates",install,400)).reason,"releaseInvalid");
  assert.equal((await post("init")).version,prior);
  altered=false;
  if(process.argv.includes("--paired")){
    const {throughTunnel}=await import(pathToFileURL(join(root,"handoff.js")));
    const {updatePair}=await import(pathToFileURL(join(root,"paired-update.js")));
    const port=Number(new URL(origin).port);
    const request=await throughTunnel({op:"begin",channel:"update"},port);
    assert.equal(live().confirm(request.code),true);
    const grant=await throughTunnel({op:"poll",id:request.id},port);
    const peer=updatePair(port);
    peer.accept(grant.updateKey);
    assert.deepEqual(await peer.execute({op:"check"}),{current:prior,version});
    await assert.rejects(peer.execute({op:"install",confirm:"wrong"}),{reason:"serverMismatch"});
    assert.equal((await peer.execute({op:"check"})).version,version);
    const done=await peer.execute({op:"install",confirm:version});
    assert.equal(done.current,version);
    await assert.rejects(peer.execute({op:"install",confirm:version}),{reason:"serverMismatch"});
    console.log("PASS paired loopback server authorization, signed switch and single use");
  }else if(process.env.ALEX_BROWSER_TEST){
    const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
    const browser=await chromium.launch({channel:"msedge",headless:true});
    try{
      const page=await browser.newPage();
      await page.goto(live().authorize());
      await page.locator(".tone").first().waitFor();
      await page.locator("#updates[open]").waitFor({timeout:10000});
      assert.ok((await page.locator("#updateCurrent").innerText()).includes(prior));
      assert.equal(await page.locator("#updateNotes > div strong").innerText(),"新版 "+version);
      assert.equal(await page.locator("#updateNotes > ul li").first().textContent(),proposal.notes.split("\n")[0].replace(/^• /,""));
      console.log("PASS authenticated server startup offers update before explicit installation");
      assert.equal(await page.locator("[data-update]").count(),0);
      await page.getByText("更新并重载",{exact:true}).click();
      await page.getByText("更新成功，已重新连接").waitFor({timeout:120000});
      assert.match(await page.locator("#updateCurrent").innerText(),new RegExp(version));
      assert.equal(await page.locator("#updateNotes > div strong").innerText(),"当前版本 "+version);
      console.log("PASS server browser reload, new admin session and confirmed version");
    }finally{await browser.close()}
  }else{
    const result=await post("updates",install);
    assert.equal(result.rollback,false);
  }
  assert.equal(live().origin,origin);
  await post("init",{},403);
  assert.equal(await login(live().authorize().split("#")[1]),version);
  console.log("PASS authenticated source update, modified package refused, hot reload, old session revoked, same port and settings");
  await live().retire();
  live=await managed(root,{...options,port:Number(new URL(origin).port)});
  assert.equal(await login(live().authorize().split("#")[1]),version);
  console.log("PASS verified server version retained across restart");
}finally{await live().retire()}
