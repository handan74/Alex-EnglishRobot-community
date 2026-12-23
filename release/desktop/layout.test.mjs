// Run against an unconfigured build, never a user's installed directory.
import {strict as assert} from "node:assert";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {mkdtemp,mkdir,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
const app=resolve(process.argv[2]);
const {start}=await import(pathToFileURL(join(app,"preview.js")));
const server=await start(await mkdtemp(join(tmpdir(),"alex-layout-")));
const browser=await chromium.launch({channel:"msedge",headless:true});
try{
  const page=await browser.newPage({colorScheme:"dark"});
  await page.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.lastCopy=text;}}}));
  await page.addInitScript(()=>{
    const bridge=new EventTarget();
    window.sent=[];
    bridge.postMessage=msg=>{window.lastAction=msg;window.sent.push(msg)};
    window.startDesktop=()=>bridge.dispatchEvent(new MessageEvent("message",{data:"desktop-start"}));
    Object.defineProperty(window.chrome,"webview",{value:bridge});
    window.mockUpdate=(phase,extra={})=>bridge.dispatchEvent(new MessageEvent("message",{data:{
      kind:"desktop-update",current:"0.6.3-rc.35",version:"0.6.3-rc.36",size:43476992,phase,
      notes:"客户端和已连接的机器人可一起更新。\n保留常驻配置，改善小窗口的显示效果。",...extra
    }}));
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror",error=>{throw error});
  for(const phase of ["current","error","available","ready","manual"]){
    await page.goto("about:blank");await page.goto(server.authorize());
    await page.waitForSelector(".tone");
    await page.evaluate(()=>{window.startDesktop();window.startDesktop()});
    await page.waitForFunction(()=>window.sent.includes("update:check"));
    if(phase==="manual")await page.click("#openUpdate");
    if(phase==="available")await page.click("#openGuide");
    await page.evaluate(value=>window.mockUpdate(value==="manual"?"current":value),phase);
    if(phase==="available"){
      assert.equal(await page.locator("#updates").isVisible(),false);
      await page.click("#guideClose");
    }
    if(["manual","available","ready"].includes(phase)){
      await page.waitForSelector("#updates[open]");
      assert.equal(await page.locator("#updateLogTitle").innerText(),"更新日志");
      const first=page.locator("#updateNotes > div strong");
      assert.match(await first.innerText(),phase==="manual"?/当前版本 0\.6\.3-rc\.35/:/新版 0\.6\.3-rc\.36/);
      assert.equal(await page.locator("#updateNotes > ul li").count(),2);
      await page.click("#updateNotes summary");
      assert.match(await page.locator("#updateNotes details").innerText(),/0\.6\.3-rc\.26/);
      if(phase!=="manual")assert.equal(await page.locator("#updateNext").innerText(),"立即更新");
      await page.click("#updateLater");
    }else assert.equal(await page.locator("#updates").isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>window.sent.filter(m=>m.startsWith("update:")&&m!=="update:cancel")),["update:check"]);
  }
  console.log("PASS startup single check, quiet current/error, deferred offer, ready and manual overlap");
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.waitForSelector(".tone");
  await page.evaluate(()=>document.documentElement.classList.add("desktopFrame"));
  assert.deepEqual(await page.locator("header .headerTool").allTextContents().then(items=>items.map(v=>v.trim())),["功能自检","新手指南","检查更新"]);
  assert.equal(await page.isVisible("#modeSwitch"),false);
  async function measure(label){
    const result=await page.evaluate(()=>{
      const doc=document.scrollingElement;
      const overflow=e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight];
      const panes=[".trialFields",".partnerFields"].map(s=>overflow(document.querySelector(s)));
      const buttons=["#wechat","#qq","#openChecks","#go","#save"].map(s=>{
        const b=document.querySelector(s).getBoundingClientRect();
        return Math.round(b.bottom);
      });
      return {doc:overflow(doc),panes,buttons,mainHeight:document.querySelector("main").clientHeight};
    });
    console.log(label,JSON.stringify(result));
    assert.deepEqual(result.doc,[0,0]);
    if(page.viewportSize().width>=760)assert.ok(Math.max(...result.buttons)<=page.viewportSize().height);
    return result;
  }
  for(const [width,height] of [[1707,996],[1266,824],[1440,900],[1280,800],[1366,700],[1280,655],[1024,640],[900,600],[800,540],[760,480],[610,440],[390,760],[1920,1200]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.documentElement.classList.toggle("compactFrame",innerWidth-138<400));
    const gap=await page.evaluate(()=>{
      const picker=document.querySelector(".appearance").getBoundingClientRect();
      const logo=document.querySelector("header .logo").getBoundingClientRect();
      const checks=document.getElementById("openChecks").getBoundingClientRect();
      const guide=document.getElementById("openGuide").getBoundingClientRect();
      const update=document.getElementById("openUpdate").getBoundingClientRect();
      return Math.min(checks.left-logo.right,guide.left-checks.right,update.left-guide.right,picker.left-update.right,innerWidth-138-picker.right);
    });
    assert.ok(gap>=4,"caption overlap at "+width);
    if([1266,610,390].includes(width)){
      await page.locator("#openUpdate").click();
      assert.equal(await page.evaluate(()=>window.lastAction),"update:check");
      await page.evaluate(()=>window.mockUpdate("available"));
      if(width===1266)await page.screenshot({path:join(app,"..","..","updates.png")});
      assert(await page.locator("#updates").evaluate(e=>e.scrollWidth===e.clientWidth));
      assert(await page.locator("#updateNext").evaluate(e=>e.getBoundingClientRect().bottom<=e.closest("dialog").getBoundingClientRect().bottom));
      await page.click("#updateNotes summary");
      await page.locator("#updateNotes").evaluate(el=>{el.scrollTop=35});
      await page.locator("#updateNext").click();
      await page.waitForFunction(()=>window.lastAction==="update:download");
      await page.evaluate(()=>window.mockUpdate("downloading",{percent:47}));
      assert.equal(await page.locator("#updateProgress").getAttribute("value"),"47");
      assert.equal(await page.locator("#updateNotes").evaluate(el=>el.scrollTop),35);
      assert.match(await page.locator("#updateNotes").innerText(),/客户端和已连接的机器人/);
      await page.keyboard.press("Escape");
      await page.waitForFunction(()=>window.lastAction==="update:cancel");
      await page.locator("#openGuide").click();
      await page.locator("#guide[open]").waitFor();
      if(width===1266)await page.screenshot({path:join(app,"..","..","new-guide.png")});
      assert.equal(await page.locator("#guideLines .command-copy").count(),1);
      for(const command of ["/status"]){
        const row=page.locator("#guideLines .command-copy").filter({has:page.getByText(command,{exact:true})});
        await row.locator(".copy-action").click();
        assert.equal(await page.evaluate(()=>window.lastCopy),command);
        assert(await page.locator("#guideBody").evaluate(e=>e.scrollWidth===e.clientWidth));
      }
      await page.keyboard.press("Escape");
      await page.locator("#guide").waitFor({state:"hidden"});
      await page.click("#openChecks");
      await page.waitForSelector("#checks[open]");
      assert.equal(await page.locator("#checkRows .checkRow").count(),6);
      assert.equal(await page.locator("#checkAll").isVisible(),false);
      assert.equal(await page.innerText("#checkSettings"),"填写模型");
      await page.click("#checkSettings");
      await page.locator("#checks").waitFor({state:"hidden"});
      await page.locator("#wechat").click();
      await page.locator('[data-view="desktop"]').click();
      await page.fill("#service","https://model.invalid/v1");
      await page.fill("#accessKey","fixture-only");
      await page.fill("#modelName","demo");
      await page.check("#accept");
      await page.click("#setupChecks");
      await page.waitForSelector("[data-check=speech] [data-mode=test]");
      assert.ok(await page.locator("#checkBody").evaluate(e=>e.scrollWidth===e.clientWidth));
      assert.ok(await page.locator("#checkActions").evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
      await page.screenshot({path:join(app,"..","..","checks-"+width+".png")});
      await page.click("#checkClose");
      await page.click("#close");
      await page.locator("#details").waitFor({state:"hidden"});
    }
    const label=width+"x"+height;
    const result=await measure(label);
    if(width>=800&&height>=540)assert.deepEqual(result.panes,[[0,0],[0,0]],label);
    await page.mouse.move(width/4,height/2);
    await page.mouse.wheel(0,700);
    assert.equal(await page.evaluate(()=>window.scrollY),0);
    if([1707,1266,1280,900,800].includes(width))await page.screenshot({path:join(app,"..","..",label+".png")});
  }
  await page.setViewportSize({width:1266,height:824});
  await page.emulateMedia({colorScheme:"light"});
  const legacy=(await page.locator("#cloudList").innerText()).includes("原 Worker");
  assert.equal(await page.locator("[data-update]").count(),0);
  const target=legacy?"fixture-original":"alex-"+"c".repeat(24);
  let upgrades=0,revision="ab".repeat(16),build="0.6.3-rc.35";
  await page.route("**/control",route=>{
    const body=route.request().postDataJSON();
    if(body.op==="status")return route.fulfill({json:{cloud:true,deployment:{legacy,target}}});
    if(body.op==="cloudInstall")return route.fulfill({json:{phase:"ready"}});
    const live={target,revision,snapshot:"de".repeat(32),ticket:"fixture",build,current:"0.6.3-rc.26"};
    if(body.op===(legacy?"cloudOriginalUpgrade":"cloudUpgrade")){
      if(legacy)assert.equal(body.ticket,live.ticket);
      assert.equal(body.confirm,target);assert.equal(body.revision,revision);
      assert.equal(body.snapshot,live.snapshot);
      live.current=live.build;upgrades++;
    }else assert.equal(body.op,legacy?"cloudOriginal":"cloudVersion");
    return route.fulfill({json:live});
  });
  await page.evaluate(()=>refresh());
  await page.click("#openUpdate");
  await page.evaluate(()=>window.mockUpdate("error",{message:"未授权",authorize:true}));
  await page.getByText("更新 Cloudflare",{exact:true}).waitFor();
  assert.equal(upgrades,0);
  assert.equal(await page.locator("#updateLogin").isVisible(),true);
  assert.match(await page.locator("#updateNotes").innerText(),/当前版本 0\.6\.3-rc\.35/);
  await page.click("#updateNext");
  await page.getByText(/生产版本核对通过/).waitFor();
  assert.equal(upgrades,1);
  await page.click("#updateClose");
  await page.click("#openUpdate");
  await page.evaluate(()=>window.mockUpdate("available"));
  await page.getByText("一键更新",{exact:true}).waitFor();
  await page.screenshot({path:join(app,"..","..","unified.png")});
  await page.click("#updateNext");
  await page.waitForFunction(()=>window.lastAction==="update:download");
  await page.evaluate(()=>window.mockUpdate("ready"));
  await page.waitForFunction(()=>window.lastAction.startsWith("update:install:"));
  const plan=await page.evaluate(()=>window.lastAction.slice("update:install:".length));
  assert.ok(!Object.hasOwn(JSON.parse(plan),"notes"));
  assert.equal(JSON.parse(plan).target,target);
  assert.equal(upgrades,1);
  build="0.6.3-rc.36";
  async function resume(changed){
    revision=(changed?"cd":"ab").repeat(16);
    await page.goto("about:blank");await page.goto(server.authorize());
    await page.waitForSelector("#daily");
    await page.evaluate(({plan,build})=>{
      config.version=build;
      window.chrome.webview.dispatchEvent(new MessageEvent("message",{data:{kind:"update-resume",plan}}));
    },{plan,build});
    await page.getByText(changed?/部署目标或版本有变化/:/生产版本核对通过/).waitFor();
  }
  await resume(true);assert.equal(upgrades,1);
  await resume(false);assert.equal(upgrades,2);
  await page.unroute("**/control");
  console.log("PASS one confirmation, built-in Worker upgrade, restart continuation and revision drift");
  await page.goto("about:blank");await page.goto(server.authorize());await page.waitForSelector(".tone");
  await page.click("#openUpdate");
  await page.evaluate(()=>window.mockUpdate("current"));
  await page.click("#updateServer");
  await page.locator("#sshForm").waitFor();
  assert.match(await page.locator("#routeTitle").innerText(),/检查更新/);
  assert(await page.evaluate(()=>channel==="update"));
  await page.click("#close");
  await page.click("#openUpdate");
  await page.evaluate(()=>window.mockUpdate("error",{message:"暂时无法检查更新"}));
  const {releaseNotes}=await import(pathToFileURL(join(app,"release-info.js")));
  assert.ok((await page.locator("#updateNotes").innerText()).includes(releaseNotes[0].items[0]));
  await page.click("#updateNext");
  assert.equal(await page.evaluate(()=>window.lastAction),"update:check");
  await page.evaluate(()=>window.mockUpdate("ready",{notes:"<img src=x>"}));
  assert.match(await page.locator("#updateNotes").innerText(),/<img src=x>/);
  assert.equal(await page.locator("#updateNotes img").count(),0);
  assert.match(await page.locator("#updateHint").innerText(),/自动重启/);
  await page.click("#updateClose");
  await page.click("#openUpdate");
  assert.doesNotMatch(await page.locator("#updateNotes").innerText(),/<img src=x>/);
  await page.evaluate(()=>window.mockUpdate("available",{notes:"A".repeat(4000)}));
  assert(await page.locator("#updateNotes").evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth===el.clientWidth));
  await page.click("#updateClose");
  let installs=0;
  await page.route("**/server-update",route=>{
    const body=route.request().postDataJSON();
    if(body.op==="check")return route.fulfill({json:{current:"0.6.3-rc.26",version:"0.6.3-rc.36"}});
    assert.equal(body.confirm,"0.6.3-rc.36");installs++;
    return route.fulfill({status:400,json:{reason:"serverLost"}});
  });
  await page.evaluate(()=>window.dispatchEvent(new Event("server-connected")));
  await page.evaluate(()=>window.mockUpdate("available"));
  await page.getByText("一键更新",{exact:true}).click();
  await page.waitForFunction(()=>window.lastAction==="update:download");
  assert.equal(installs,0);
  await page.evaluate(()=>window.mockUpdate("ready"));
  await page.getByText(/无法核实服务器版本/).waitFor();
  assert.equal(installs,1);
  assert.ok(!await page.evaluate(()=>window.sent.some(s=>s.startsWith("update:install"))));
  await page.click("#updateClose");
  await page.unroute("**/server-update");
  await page.evaluate(()=>{config.pairedServer=false});
  console.log("PASS server failure prevents desktop activation");
  await page.evaluate(()=>success("QQ 已成功配对。","qq"));
  assert.deepEqual(await page.locator("#successBox code").allTextContents(),["/status"]);
  assert.match(await page.locator("#successBox").innerText(),/日常管理/);
  await page.locator("#successGuide .quiet").click();
  await page.locator("#guideClose").click();
  assert(await page.locator("#successBox").isVisible());
  await page.locator("#close").click();
  await page.evaluate(()=>pairing("demo",true));
  assert.match(await page.locator("#cloudPairGuide").innerText(),/管理部署/);
  await page.locator("#close").click();
  await page.locator("#trialAPI .manage").click();
  await measure("tools");
  assert(await page.locator("#trialAPI .toolsPanel").isVisible());
  assert(await page.locator("#go").evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await page.locator("#trialAPI .manage").click();
  await page.locator("#trialPlan .byPlan").click();
  await page.waitForSelector("#trialPlan .planLimits");
  await measure("account");
  await page.locator("#trialPlan .byKey").click();
  await page.evaluate(()=>{
    document.querySelector("#manager").hidden=false;
    document.querySelector("#runtimeTitle").textContent="正在运行";
    document.querySelector("#running").textContent="微信与 QQ 已连接";
    document.querySelector("#toggle").textContent="停止收信";
  });
  await measure("manager");
  await page.screenshot({path:join(app,"..","..","manager.png")});
  await page.evaluate(()=>{
    document.querySelector("#setup").hidden=true;
    document.querySelector("#chat").hidden=false;
    for(let i=0;i<50;i++)document.querySelector("#feed").append(Object.assign(document.createElement("p"),{textContent:"Hello!"}));
  });
  await measure("chat");
  assert(await page.evaluate(()=>document.querySelector("#feed").scrollHeight>document.querySelector("#feed").clientHeight));
  assert(await page.locator("#submit").evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));

  // Reproduce first login on a device without an installation record.

  let linked=false,inspectFailure=false;
  const {diagnostics}=await import(pathToFileURL(join(app,"cloud-discovery.js")));
  const {inspectRoutes}=await import(pathToFileURL(join(app,"diagnostics.js")));
  const cloudReport={...diagnostics([{type:"ai",name:"AI"}]),linked:true};
  const cloudRows=inspectRoutes({...cloudReport.vars,MODEL:"saved"},cloudReport);
  const match={target:"alex-"+"d".repeat(24),account:"12345678",qq:true,legacy,ticket:"test"};
  const ops=[];
  await page.route("**/control",route=>{
    const data=route.request().postDataJSON();
    ops.push(data.op);
    const reply=json=>route.fulfill({json});
    if(data.op==="status")return reply(linked?{cloud:true,deployment:{linked,legacy,target:match.target}}:{});
    if(data.op==="cloudCheck")return reply({phase:"ready",version:"fixture"});
    if(linked&&["cloudInspect","cloudList","cloudLogin"].includes(data.op)){
      if(inspectFailure)return route.fulfill({status:400,json:{reason:"discovery"}});
      return reply({target:match.target,linked,qq:true,current:"0.6.3-rc.35"});
    }
    if(data.op==="cloudLogin")return reply({accounts:[],matches:[match]});
    if(data.op==="cloudLink"){
      assert.equal(data.ticket,match.ticket);
      assert.equal(data.confirm,match.target);
      linked=true;
      return reply({linked,target:match.target,qq:true});
    }
    if(data.op==="diagnose")return reply({linked,cloud:true,target:match.target,qq:true,web:true,rows:cloudRows});
    if(["cloudOriginal","cloudVersion"].includes(data.op))return reply({...match,snapshot:"de".repeat(32),current:"0.6.3-rc.26",build:"0.6.3-rc.35",revision:"fd".repeat(16)});
    throw Error("Unexpected action "+data.op);
  });
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.click("#wechat");
  await page.click("[data-view=cloud]");
  await page.click("#cloudLogin");
  await page.waitForSelector("#foundBots button");
  assert.equal(linked,false);
  assert.equal(await page.locator("#configure").isVisible(),false);
  await page.click("#foundBots button");
  await page.waitForSelector("#daily");
  assert.equal(await page.locator("main").isVisible(),false);
  await page.screenshot({path:join(app,"..","..","linked.png")});
  assert.equal(await page.locator("#more,#moreActions,#workerUpdate").count(),0);
  assert.equal(await page.isVisible("#platforms"),false);
  assert.equal(await page.isVisible("header #openChecks"),true);
  assert.equal(await page.getAttribute("#showDaily","aria-pressed"),"true");
  const position=await page.locator("#modeSwitch").boundingBox();
  await page.click("#showDaily");
  await page.click("#showSetup");
  assert.equal(await page.getAttribute("#showSetup","aria-pressed"),"true");
  assert.equal(await page.isVisible("#platforms"),true);
  assert.deepEqual(await page.locator("#modeSwitch").boundingBox(),position);
  await page.waitForSelector("main");
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.waitForSelector("#daily");
  await page.click("#openChecks");
  await page.getByText(/已重新核对生产版本/).waitFor();
  for(const [key,label] of [["speech","Aura 2"],["image","FLUX.1 Schnell"]]){
    const row=page.locator('#checkRows [data-check="'+key+'"]');
    const text=await row.innerText();
    assert.ok(text.includes("Workers AI 默认模型")&&text.includes(label)&&text.includes("待云端验证"),text);
    assert.equal(await row.locator("button").count(),0);
  }
  assert.equal(await page.locator("#checkAll").isVisible(),false);
  console.log("PASS cloud media defaults shown without configuration prompts or automatic paid tests");
  await page.click("#checkClose");
  await page.click("#prefs");
  await page.getByText("部署核对通过",{exact:true}).waitFor();
  assert.equal(ops.at(-1),"cloudInspect");
  assert.ok((await page.innerText("#toolHint")).includes(match.target));
  assert.match(await page.innerText("#toolHint"),/0\.6\.3-rc\.35[\s\S]*QQ 已配置/);
  assert.equal(await page.isVisible("#details[open]"),true);
  await page.click("#close");
  inspectFailure=true;
  await page.click("#prefs");
  await page.getByText("未能核对部署",{exact:true}).waitFor();
  assert.doesNotMatch(await page.innerText("#running"),/已核对部署/);
  inspectFailure=false;
  await page.click("#cloudList");
  await page.getByText("部署核对通过",{exact:true}).waitFor();
  assert.equal(ops.at(-1),"cloudList");
  await page.click("#close");
  console.log("PASS read-only deployment verification stays open, clears stale results and retries");
  await page.click("#openUpdate");
  await page.evaluate(()=>window.mockUpdate("current"));
  await page.waitForSelector("#updateNext");
  assert.equal(ops.at(-1),legacy?"cloudOriginal":"cloudVersion");
  await page.click("#updateLater");
  assert.ok(!ops.some(op=>/Upgrade|Deploy|Update|QR/.test(op)));
  await page.unroute("**/control");
  console.log("PASS verified cloud link opens management, persists over navigation, diagnostics and explicit upgrade");

  for(const remote of [false,true]){
    await page.route("**/control",route=>{
      assert.equal(route.request().postDataJSON().op,"status");
      return route.fulfill({json:{saved:true}});
    });
    await page.route("**/init",async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),remote,pairedChannel:remote?"qq":undefined}});
    });
    await page.goto("about:blank");await page.goto(server.authorize());
    await page.waitForSelector("#daily");
    assert.equal(await page.innerText("#runtimeBadge"),remote?"自建服务器":"本机服务器");
    assert.match(await page.innerText("#running"),/已保存常驻/);
    assert.equal(await page.locator("#details").isVisible(),false);
    assert.equal(await page.locator("#toggle").innerText(),"恢复运行");
    await page.unroute("**/init");
    await page.unroute("**/control");
  }
  console.log("PASS local/SSH saved installs open management without rebinding or resuming");

  await page.route("**/control",r=>r.fulfill({json:{active:true,running:true,qq:true,paired:false,pair:"123456",model:"test"}}));
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.click("#continuePair");
  await page.waitForSelector("#pairCode");
  await page.unroute("**/control");
  let trusted=false,learning=true,reads=0,lists=0,expired=true,upgrade=true;
  const calls={},session={fields:{nickname:"Sam"},expires:Date.now()+240000,revision:"r1",shareQQ:true};
  let failNext=false,documents=0;
  page.on("request",r=>{if(r.isNavigationRequest()&&new URL(r.url()).pathname==="/history")documents++});
  await page.route("**/control",r=>r.fulfill({json:{cloud:true,deployment:{target,linked:true,legacy}}}));
  await page.route("**/desktop",r=>{
    const {op}=r.request().postDataJSON();
    if(op==="prepare")return r.fulfill({json:{origin:"https://test.invalid",upgrade}});
    if(op==="start")return r.fulfill({json:{id:"fixture",code:"a".repeat(40)}});
    if(op==="poll"&&expired)return r.fulfill({status:400,json:{reason:"deviceExpired"}});
    if(op==="poll")trusted=true;
    return r.fulfill({json:trusted?{session:"b".repeat(64)}:{}});
  });
  await page.route("**/api/*",async r=>{
    const path=new URL(r.request().url()).pathname;
    assert.equal(r.request().headers()["x-private"],"b".repeat(64));
    if(path==="/api/read"){reads++;return r.fulfill({json:session})}
    if(path==="/api/save"){
      const body=r.request().postDataJSON();
      assert.equal(body.revision,session.revision);assert.equal(body.shareQQ,true);
      await new Promise(ok=>setTimeout(ok,80));
      session.fields=body.fields;session.revision="r2";return r.fulfill({json:session});
    }
    if(path==="/api/logout"){trusted=false;return r.fulfill({json:{}})}
    const {op,key,value}=r.request().postDataJSON();
    calls[op]=(calls[op]||0)+1;
    if(op==="list"){lists++;await new Promise(ok=>setTimeout(ok,180));return r.fulfill({json:{rows:[{id:1,content:"Hello",day:"2026-12-22",role:"user",platform:"WeChat"}]}})}
    if(op==="calendar")return r.fulfill({json:{month:"2026-12",days:[]}});
    if(op==="operations"){
      if(failNext){failNext=false;return r.fulfill({status:503,json:{}})}
      const now=Date.now(),row={calls:24,failed:1,tokens:37978,at:now,ok:true};
      return r.fulfill({json:{model:"Example-Audio-1",now,shared:true,connected:true,
        status:{tick:row,poll:row,gateway:row},total:{...row,priced:18,metered:24},services:{chat:row},costs:[{currency:"USD",amount:0.4}],traffic:{wx:{send:row}}}});
    }
    if(op==="spaces"){
      await new Promise(ok=>setTimeout(ok,220));
      return r.fulfill({json:{current:{counts:{chats:4,recent:2,notes:1,words:10,speech:0,files:0}},space:"original",spaces:[]}});
    }
    if(op==="companion")return r.fulfill({json:{values:{custom:[],news:true,WeChat:true,enabled:true},customTopics:true}});

    if(op==="setting"&&key==="learning")learning=value;
    if(op==="channels")return r.fulfill({json:{channels:{WeChat:{values:{morningTime:"08:00",eveningTime:"21:00"}}}}});
    return r.fulfill({json:{settings:{initialized:true,enabled:true},shared:true,learningOff:!learning,notes:[{id:1,quote:"I like jazz.",kind:"interest"}],total:4,recent:2,companion:true,speaking:true}});
  });
  await page.setViewportSize({width:1266,height:824});
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.click("#private");
  await page.waitForSelector("#deviceUpgrade");
  assert.equal(await page.isVisible("#deviceStart"),false);
  await page.click("#close");
  upgrade=false;
  await page.click("#private");
  await page.click("#ticketLogin summary");
  await page.click("#login");
  await page.waitForSelector("#ticketFeedback:not(:empty)");
  await page.click("#deviceStart");
  await page.waitForSelector("#deviceChallenge code");
  assert.match(await page.innerText("#deviceChallenge"),/等待私聊确认/);
  assert.equal(await page.isVisible("#ticketFeedback"),false);
  await page.getByText("重新生成确认指令",{exact:true}).waitFor();
  assert.equal(await page.locator("#deviceChallenge code").count(),0);
  expired=false;
  await page.click("#deviceStart");
  await page.waitForSelector("#deviceChallenge code");
  const inner=page.frameLocator("#workspace");
  await inner.locator("#dashName").waitFor();
  assert.equal(await inner.locator("#dashName").innerText(),"主模型 · Example-Audio-1");
  assert.deepEqual(await inner.locator("nav button").allTextContents(),["仪表盘","聊天记录","记忆","资料","机器人设置","备份与恢复"]);
  await page.screenshot({path:join(app,"..","..","dashboard.png")});
  await inner.locator("#settings").click();
  await inner.locator("#preferences label").first().waitFor();
  assert.equal(lists,0);
  assert.equal(reads,1);
  await inner.getByText("自动学习长期记忆",{exact:true}).click();
  await inner.getByText("自动学习长期记忆",{exact:true}).locator("input:not(:checked)").waitFor();
  assert.equal(learning,false);
  await inner.locator("#preferences .section-link").first().click();
  await inner.getByText("每日问候 · 北京时间").waitFor();
  await inner.locator("#closePopup").click();
  await page.click("#showSetup");await page.waitForSelector("main");
  await page.click("#showDaily");
  await page.waitForSelector("#workspace");
  for(const [width,height] of [[760,480],[390,760],[1266,824]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>{
      document.documentElement.classList.add("desktopFrame");
      document.documentElement.classList.toggle("compactFrame",innerWidth-138<400);
    });
    assert.ok(await page.locator("#manager").evaluate(e=>e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight),"manager overflow at "+width);
    assert.equal(await page.isVisible(".channels"),false);
    assert.equal(await page.locator("header .headerTool:visible").count(),3);
    await page.emulateMedia({colorScheme:"dark"});
    await page.screenshot({path:join(app,"..","..","daily-"+width+".png")});
    await page.emulateMedia({colorScheme:"light"});
    assert.ok(await page.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight&&document.querySelector("#workspace").clientHeight>160));
    assert.ok(await inner.locator("#preferences").evaluate(e=>e.scrollWidth<=e.clientWidth));
    assert.ok(await inner.locator("nav button").evaluateAll(items=>items.every(item=>{
      const box=item.getBoundingClientRect();
      return box.top>=0&&box.bottom<=innerHeight&&box.width>0;
    })),"clipped navigation at "+width);
  }
  await page.screenshot({path:join(app,"..","..","settings.png")});
  await page.goto("about:blank");await page.goto(server.authorize());
  await inner.locator("#dashName").waitFor();
  assert.equal(reads,2);
  await inner.locator("#profile").click();
  await inner.locator("#editor").waitFor();
  await inner.locator("#nickname").fill("Draft");
  const before={...calls},loaded=documents;
  const switches=await inner.locator("nav").evaluate(async nav=>{
    const buttons=[...nav.querySelectorAll("button")],start=performance.now();
    for(let i=0;i<120;i++){
      const button=buttons[i%6];button.click();
      if(!button.matches('[aria-current="page"]'))throw Error("slow navigation");
      await new Promise(ok=>setTimeout(ok,5));
    }
    buttons[3].click();
    return Math.round(performance.now()-start);
  });
  await page.waitForTimeout(320);
  assert.equal(documents,loaded);
  assert.equal(await inner.locator("#nickname").inputValue(),"Draft");
  assert.equal(await inner.locator("#title").textContent(),"资料");
  assert.equal(await inner.locator("dialog[open]").count(),0);
  for(const key of ["summary","list","operations","spaces","calendar"])assert.ok((calls[key]||0)-(before[key]||0)<=1,key+" read storm");
  console.log("PASS 120 switches in "+switches+" ms including 5ms pauses",calls);
  await page.screenshot({path:join(app,"..","..","profile.png")});
  await inner.locator("#editor").evaluate(form=>{
    form.requestSubmit();document.getElementById("home").click();
  });
  await inner.getByText("资料已保存。").waitFor();
  await inner.locator("#thread .text").first().waitFor();
  assert.equal(await inner.locator("#title").textContent(),"聊天记录");
  assert.equal(session.fields.nickname,"Draft");
  for(const [id,target] of [["memory","#memoryPane .line"],["backup","#backupPane h3"],["home","#thread .text"],["dashboard","#dashName"]]){
    await inner.locator("#"+id).click();await inner.locator(target).first().waitFor();
    assert.equal(await inner.locator("dialog[open]").count(),0);
    await page.screenshot({path:join(app,"..","..",id+"-light.png")});
  }
  failNext=true;
  await inner.locator("#dashHeading button").click();
  await inner.getByText("重新加载",{exact:true}).click();
  await inner.locator("#dashName").waitFor();
  await inner.locator("#settings").click();
  await inner.getByText("主动陪伴",{exact:true}).click();
  await inner.locator(".categories").waitFor();
  assert.equal(await inner.locator(".categories label").count(),12);
  await inner.getByLabel("自定义公开主题").fill("pottery");
  await inner.getByText("保存",{exact:true}).click();
  await inner.getByText(/请确认可公开搜索/).waitFor();
  await inner.locator("#closePopup").click();
  await inner.locator("#profile").click();
  assert.equal(await inner.locator("#nickname").inputValue(),"Draft");
  await inner.locator("#logout").click();
  await page.waitForSelector("#gate");
  assert.equal(trusted,false);
  assert.equal(await page.evaluate(()=>sessionStorage.privateToken),undefined);
  console.log("PASS in-client settings, device login, save, automatic return, profile, no prefetch of chats, revoke and compact sizes");
  await page.unroute("**/control");
  await page.unroute("**/desktop");
  await page.route("**/desktop",r=>r.fulfill({json:{}}));
  const original=server.runtime.dir,ref=JSON.stringify({name:match.target,linked:true,legacy});
  await mkdir(original,{recursive:true});
  await writeFile(join(original,"target.json"),ref);
  await page.goto("about:blank");await page.goto(server.authorize());
  await page.waitForSelector("#daily");
  await page.click("#bots");
  assert.equal(await page.innerText(".botCard .hostBadge"),"Cloudflare");
  await page.hover(".botCard .selectBot");
  assert.ok(await page.locator(".botCard").evaluate(e=>getComputedStyle(e).borderWidth==="2px"&&getComputedStyle(e).borderStyle==="solid"));
  await page.screenshot({path:join(app,"..","..","hover.png")});
  await page.click(".editBot");
  await page.fill("#botLabel","  口语练习  ");
  await page.press("#botLabel","Enter");
  await page.locator(".botCard strong").filter({hasText:"口语练习"}).waitFor();
  assert.equal(await page.innerText("#runtimeTitle"),"口语练习");
  assert.equal(await page.innerText("#runtimeBadge"),"Cloudflare");
  assert.ok((await page.innerText(".selectBot small")).includes(match.target));
  assert.equal(await readFile(join(original,"target.json"),"utf8"),ref);
  await page.emulateMedia({colorScheme:"dark"});
  await page.screenshot({path:join(app,"..","..","management.png")});
  await page.click(".editBot");
  await page.setViewportSize({width:390,height:760});
  await page.emulateMedia({colorScheme:"light"});
  await page.fill("#botLabel","a".repeat(32));
  await page.click("#saveBotLabel");
  await page.locator(".botCard strong").filter({hasText:"a".repeat(32)}).waitFor();
  assert.ok(await page.locator("#details").evaluate(e=>e.scrollWidth<=e.clientWidth));
  await page.click(".editBot");
  await page.click("#resetBotLabel");
  await page.getByText("已恢复默认名称。").waitFor();
  assert.equal(await page.innerText("#runtimeTitle"),"我的机器人");
  await page.click(".editBot");
  await page.fill("#botLabel","口语练习");
  await page.screenshot({path:join(app,"..","..","rename.png")});
  await page.click("#saveBotLabel");
  await page.waitForSelector("#botRename",{state:"hidden"});
  await page.click("#close");
  await page.setViewportSize({width:1266,height:824});
  console.log("PASS management name, reset, deployment badge and mobile layout");
  for(const platform of ["wechat","qq"]){
    await page.waitForSelector("#daily");
    await page.click("#showSetup");
    await page.click("#"+platform);
    await page.waitForSelector("#botPicker");
    assert.match(await page.innerText("#routeTitle"),platform==="qq"?/QQ/:/微信/);
    await page.locator("#botOptions .primary").click();
    await page.waitForSelector("#picker");
    assert.match(await page.innerText("#routeTitle"),platform==="qq"?/QQ/:/微信/);
    assert.equal(await page.isEnabled("#save"),true);
    assert.equal(await page.locator("#routes button:visible").count(),3);
    await page.click("[data-view=desktop]");
    await page.waitForSelector("#configure");
    assert.equal(await page.isVisible("#qqFields"),platform==="qq");
    await page.click("#close");
    await page.click("#bots");
    await page.locator("#botOptions button").filter({hasText:match.target}).click();
    await page.waitForSelector("#daily");
    assert.equal(server.runtime.dir,original);
    assert.equal(await page.innerText("#runtimeTitle"),"口语练习");
    assert.equal(await readFile(join(original,"target.json"),"utf8"),ref);
  }
  console.log("PASS linked Worker → add separate WeChat or QQ robot → local setup → switch back to original");
}finally{
  await browser.close();
  server.server.close();
}
