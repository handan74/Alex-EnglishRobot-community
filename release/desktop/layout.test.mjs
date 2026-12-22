// Run against an unconfigured build, never a user's installed directory.
import {strict as assert} from "node:assert";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {mkdtemp} from "node:fs/promises";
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
      kind:"desktop-update",current:"0.6.3-rc.27",version:"0.6.3-rc.28",size:43476992,phase,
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
      assert.match(await first.innerText(),phase==="manual"?/当前版本 0\.6\.3-rc\.27/:/新版 0\.6\.3-rc\.28/);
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
      const guide=document.getElementById("openGuide").getBoundingClientRect();
      const update=document.getElementById("openUpdate").getBoundingClientRect();
      return Math.min(guide.left-logo.right,update.left-guide.right,picker.left-update.right,innerWidth-138-picker.right);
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
  let upgrades=0,revision="ab".repeat(16),build="0.6.3-rc.27";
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
  assert.match(await page.locator("#updateNotes").innerText(),/当前版本 0\.6\.3-rc\.27/);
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
  build="0.6.3-rc.28";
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
  assert.match(await page.locator("#updateNotes").innerText(),/日常管理/);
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
    if(body.op==="check")return route.fulfill({json:{current:"0.6.3-rc.26",version:"0.6.3-rc.28"}});
    assert.equal(body.confirm,"0.6.3-rc.28");installs++;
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
      return reply({target:match.target,linked,qq:true,current:"0.6.3-rc.27"});
    }
    if(data.op==="cloudLogin")return reply({accounts:[],matches:[match]});
    if(data.op==="cloudLink"){
      assert.equal(data.ticket,match.ticket);
      assert.equal(data.confirm,match.target);
      linked=true;
      return reply({linked,target:match.target,qq:true});
    }
    if(data.op==="diagnose")return reply({linked,cloud:true,target:match.target,qq:true,web:true,rows:cloudRows});
    if(["cloudOriginal","cloudVersion"].includes(data.op))return reply({...match,snapshot:"de".repeat(32),current:"0.6.3-rc.26",build:"0.6.3-rc.27",revision:"fd".repeat(16)});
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
  assert.equal(await page.locator("#viewMode").isVisible(),false);
  await page.click("#more");
  assert.equal(await page.locator("#moreActions button").count(),1);
  assert.equal(await page.locator("#workerUpdate").count(),0);
  await page.click("#viewMode");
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
  assert.match(await page.innerText("#toolHint"),/0\.6\.3-rc\.27[\s\S]*QQ 已配置/);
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
    assert.match(await page.locator("#runtimeTitle").innerText(),remote?/服务器常驻/:/本机常驻/);
    assert.equal(await page.locator("#details").isVisible(),false);
    assert.equal(await page.locator("#toggle").innerText(),"恢复运行");
    await page.unroute("**/init");
    await page.unroute("**/control");
  }
  console.log("PASS local/SSH saved installs open management without rebinding or resuming");

  let trusted=false,learning=true,reads=0,lists=0,expired=true,upgrade=true;
  await page.route("**/control",r=>r.fulfill({json:{cloud:true,deployment:{target,linked:true,legacy}}}));
  await page.route("**/desktop",r=>{
    const {op}=r.request().postDataJSON();
    if(op==="prepare")return r.fulfill({json:{origin:"https://test.invalid",upgrade}});
    if(op==="start")return r.fulfill({json:{id:"fixture",code:"a".repeat(40)}});
    if(op==="poll"&&expired)return r.fulfill({status:400,json:{reason:"deviceExpired"}});
    if(op==="poll")trusted=true;
    return r.fulfill({json:trusted?{session:"b".repeat(64)}:{}});
  });
  await page.route("**/api/*",r=>{
    const path=new URL(r.request().url()).pathname;
    assert.equal(r.request().headers()["x-private"],"b".repeat(64));
    if(path==="/api/read"){reads++;return r.fulfill({json:{expires:Date.now()+60000,fields:{}}})}
    if(path==="/api/logout"){trusted=false;return r.fulfill({json:{}})}
    const {op,key,value}=r.request().postDataJSON();
    if(op==="list")lists++;
    if(op==="setting"&&key==="learning")learning=value;
    if(op==="channels")return r.fulfill({json:{channels:{WeChat:{values:{morningTime:"08:00",eveningTime:"21:00"}}}}});
    return r.fulfill({json:{settings:{initialized:true,enabled:true},shared:true,learningOff:!learning,total:4,recent:2,companion:true,speaking:true}});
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
  await inner.locator("#preferences label").first().waitFor();
  assert.equal(lists,0);
  assert.equal(reads,1);
  await inner.getByText("自动学习长期笔记",{exact:true}).click();
  await inner.getByText("自动学习长期笔记",{exact:true}).locator("input:not(:checked)").waitFor();
  assert.equal(learning,false);
  await inner.locator("#preferences .section-link").first().click();
  await inner.getByText("每日问候 · 北京时间").waitFor();
  await inner.locator("#closePopup").click();
  await page.click("#more");await page.click("#viewMode");await page.waitForSelector("main");
  await page.click("#more");await page.click("#viewMode");
  await page.waitForSelector("#workspace");
  for(const [width,height] of [[760,480],[390,760],[1266,824]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight&&document.querySelector("#workspace").clientHeight>160));
    assert.ok(await inner.locator("#preferences").evaluate(e=>e.scrollWidth<=e.clientWidth));
  }
  await page.screenshot({path:join(app,"..","..","settings.png")});
  await page.goto("about:blank");await page.goto(server.authorize());
  await inner.locator("#preferences label").first().waitFor();
  assert.equal(reads,2);
  await inner.locator("#profile").click();
  await inner.locator("#editor").waitFor();
  await inner.getByText("返回机器人设置").click();
  await inner.locator("#logout").click();
  await page.waitForSelector("#gate");
  assert.equal(trusted,false);
  assert.equal(await page.evaluate(()=>sessionStorage.privateToken),undefined);
  console.log("PASS in-client settings, device login, save, automatic return, profile, no prefetch of chats, revoke and compact sizes");
}finally{
  await browser.close();
  server.server.close();
}
