import {digest} from "./archive.js";
import {readMessage} from "./multimodal.js";
import {qqTurn} from "./qq-api.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {start,styles,levels} from "./preview.js";
import {openStore} from "./selfhost.js";

const credentials={base:"https://model.invalid/v1",key:"example-key",model:"demo"};
const choice={nickname:"Sky",style:styles[0][0],level:levels[0][0]};
const message=(content,user_openid="test_owner")=>({id:crypto.randomUUID(),author:{user_openid},content});
const incoming=(channel,text)=>channel==="wx"?readMessage([{type:1,text_item:{text}}]):qqTurn(message(text),[]).input;

async function fixture(t,reader){
  const root=mkdtempSync(join(tmpdir(),"alex-one-"));
  const http=globalThis.fetch;
  const sockets=[],prompts=[];
  const original=globalThis.WebSocket;
  globalThis.WebSocket=class extends EventTarget{
    constructor(){super();sockets.push(this)}
    send(){}
    close(){this.closed=true}
  };
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const u=new URL(url);
    if(u.hostname==="separate.invalid"&&reader)return reader(opts);
    if(u.hostname==="model.invalid"&&u.pathname.endsWith("/chat/completions")){
      prompts.push(JSON.parse(opts.body));
      return Response.json({choices:[{message:{content:"See you soon!"}}]});
    }
    if(u.hostname==="model.invalid"&&u.pathname==="/v1/responses"){
      prompts.push(JSON.parse(opts.body));
      return Response.json({output_text:JSON.stringify(["orchard","zephyr","orchard"])});
    }
    if(u.hostname==="ilinkai.weixin.qq.com"){
      if(u.pathname.endsWith("/get_bot_qrcode"))return Response.json({qrcode:"demo",qrcode_img_content:"test"});
      if(u.pathname.endsWith("/get_qrcode_status"))return Response.json({status:"confirmed",ilink_user_id:"wx-owner",bot_token:"wx-demo"});
      if(u.pathname.endsWith("/getupdates"))return Response.json({msgs:[]});
    }
    if(u.hostname==="api.bot.qq.com"){
      if(u.pathname==="/app/getAppAccessToken")return Response.json({access_token:"test",expires_in:3000});
      if(u.pathname==="/gateway")return Response.json({url:"wss://api.bot.qq.com/test"});
      if(u.pathname.endsWith("/messages"))return Response.json({id:"reply"});
    }
    throw Error("Unexpected route");
  });
  const {server,origin,runtime,authorize}=await start(root);
  t.after(async()=>{
    await runtime.close();
    server.close();server.closeAllConnections();
    globalThis.WebSocket=original;
    rmSync(root,{recursive:true,force:true});
  });
  const nonce=(await (await http(origin)).text()).match(/nonce="([a-f0-9]+)"/)[1];
  let admin="",session="";
  const post=(path,data,headers={})=>http(origin+path,{method:"POST",headers:{origin,"x-preview":nonce,
    "content-type":"application/json","x-admin":admin,"x-private":session,...headers},body:JSON.stringify(data)});
  const ask=async(path,data)=>{
    const r=await post(path,data);
    const v=await r.json();
    assert.equal(r.status,200,path+" "+data.op+" "+JSON.stringify(v));
    return v;
  };
  const command=(op,data={})=>ask("/control",{op,...data});
  const manage=(op,data={})=>ask("/api/manage",{op,...data});
  const pair=async code=>{
    const qq=runtime.chat.qq;
    await qq.handle({...message("/pair "+code),group_openid:"group"});
    assert.equal((await command("status")).paired,false);
    await qq.handle(message("/pair "+code));
    assert.equal((await command("status")).paired,true);
  };
  const login=async platform=>{
    const chat=runtime.chat;
    const m=platform==="qq"?await chat.qq.chat.issuePrivateCode(await chat.qq.load(),false):await chat.issuePrivateCode({},false);
    const ticket=m.match(/ALX1[a-f0-9]{48}/)[0];
    const r=await post("/api/login",{ticket});
    assert.equal(r.status,200);
    session=r.headers.get("x-private");
    assert.ok(session);
    assert.equal(r.headers.get("set-cookie"),null);
    assert.equal((await post("/api/login",{ticket})).status,401);
    assert.equal((await post("/api/read",{},{"x-private":""})).status,401);
    return ask("/api/read",{});
  };
  assert.equal((await post("/control",{op:"status"})).status,403);
  admin=(await ask("/authorize",{ticket:authorize().split("#")[1]})).admin;
  const add=async(platform,join=false,persist=false)=>{
    const data={choice,credentials,appId:"12345",secret:"test-secret",join,persist};
    const status=await command(platform,data);
    assert.doesNotMatch(JSON.stringify(status),/wx-demo|test-secret|example-key/);
    if(platform==="wx")return command("poll",{job:status.job});
    await pair(status.pair);
    return command("status");
  };
  return {command,manage,add,runtime,login,ask,post,root,sockets,prompts,authorize};
}

for(const first of ["wx","qq"])test("one identity, settings and private archive when "+first+" connects first",async t=>{
  // Restart runs the scheduler immediately. Keep the four-message fixture outside both check-in windows.
  t.mock.method(Date,"now",()=>Date.parse("2026-12-15T04:00:00Z"));
  const {command,manage,add,runtime,login,ask,post,root,sockets,prompts}=await fixture(t);
  const second=first==="wx"?"qq":"wx";
  await add(first);
  const profile=await login(first);
  assert.equal((await manage("summary")).memoryOff,true);
  await ask("/api/save",{revision:profile.revision,fields:{nickname:"Casey"},shareQQ:false});
  const on=await manage("setting",{key:"memory",value:true});
  assert.equal(on.settings.enabled,false);
  await manage("note",{text:"I like long walks."});
  await manage("wordAdd",{text:"orchard\nzephyr"});
  await manage("enable");
  const turn=async(platform,text)=>{
    const main=runtime.chat;
    const qq=platform==="qq";
    const state=qq?await main.qq.load():await runtime.db.get("state");
    const chat=qq?main.qq.chat:main;
    chat.send=async()=>crypto.randomUUID();
    const profile=await chat.prepareProfile(state);
    await chat.processMessage(state,{text},crypto.randomUUID(),{},profile);
  };
  await turn(first,"I planted a pear tree.");
  const before=await manage("summary");
  assert.equal(before.total,2);
  assert.equal((await post("/control",{op:second})).status,400);
  assert.equal((await add(second,true)).shared,true);
  assert.equal((await login(second)).fields.nickname,"Casey");
  assert.equal((await manage("summary")).total,2);
  assert.match(JSON.stringify(await manage("words")),/orchard/);
  await turn(second,"What did I just plant?");
  assert.match(JSON.stringify(prompts.at(-1)),/pear tree/);
  assert.match(JSON.stringify(await manage("summary")),/long walks/);
  await turn(first,"/resume");
  const channels=(await manage("channels")).channels;
  assert.equal(channels.QQ.values.morning,true);
  const {native,...qqValues}=channels.QQ.values;
  assert.equal(native,true);
  assert.deepEqual(channels.WeChat.values,qqValues);
  await manage("channel",{platform:"QQ",revision:channels.QQ.revision,values:{...channels.QQ.values,morningTime:"07:20"}});
  assert.equal((await manage("channels")).channels.WeChat.values.morningTime,"07:20");
  assert.equal((await post("/api/manage",{op:"summary"},{origin:"https://wrong.invalid"})).status,403);
  assert.equal((await post("/api/manage",{op:"summary"},{"x-admin":"wrong"})).status,403);
  assert.equal((await command("stop")).running,false);
  assert.ok(sockets.every(s=>s.closed));
  assert.equal((await command("start")).shared,true);
  assert.equal((await manage("summary")).total,4);
  assert.deepEqual(readdirSync(root),[]);
});

test("explicit persistence, pairing renewal, restart and settings update preserve the same owner",async t=>{
  const {command,manage,add,runtime,login,post}=await fixture(t);
  const cfg=await command("qq",{choice,credentials,appId:"12345",secret:"example",persist:true});
  const next=await command("rotate");
  assert.notEqual(next.pair,cfg.pair);
  await runtime.chat.qq.handle(message("/pair "+cfg.pair));
  assert.equal((await command("status")).paired,false);
  await runtime.chat.qq.handle(message("/pair "+next.pair));
  await add("wx",true);
  await login("qq");
  await manage("setting",{key:"memory",value:true});
  await manage("note",{text:"I play tennis."});
  await command("update",{choice:{...choice,nickname:"Skyler"},extras:{speechModel:"demo",speaking:true}});
  const channels=(await manage("channels")).channels;
  await manage("channel",{platform:"QQ",revision:channels.QQ.revision,values:{...channels.QQ.values,native:false}});
  await runtime.close();
  assert.equal((await post("/control",{op:"wx",choice,credentials})).status,400);
  const status=await command("resume");
  assert.equal(status.shared,true);
  assert.equal(status.settings.nickname,"Skyler");
  await login("wx");
  assert.match(JSON.stringify(await manage("summary")),/tennis/);
  assert.equal((await manage("channels")).channels.QQ.values.native,false);
});
test("nested SQLite savepoints roll back both SQL and key-value updates",async()=>{
  const db=openStore();
  db.sql.exec("CREATE TABLE sample(x INTEGER)");
  await assert.rejects(db.transaction(async tx=>{
    await tx.put("k",1);
    tx.transactionSync(()=>tx.sql.exec("INSERT INTO sample VALUES (?)",42));
    throw Error("cancel");
  }));
  assert.equal(await db.get("k"),undefined);
  assert.equal(db.sql.exec("SELECT * FROM sample").length,0);
  db.close();
});

test("PDF upload is explicit and sends only the word list to the configured reader",async t=>{
  const {add,login,manage,post,command,prompts}=await fixture(t);
  await add("wx");
  await login("wx");
  await manage("setting",{key:"memory",value:true});
  await manage("note",{text:"I like hiking."});
  const file="data:application/pdf;base64,"+Buffer.from("%PDF-example").toString("base64");
  assert.equal((await post("/api/word-file",{file})).status,422);
  assert.equal(prompts.length,1);
  await command("update",{choice,extras:{pdfModel:"document-reader"}});
  const response=await post("/api/word-file",{file});
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).words,["orchard","zephyr"]);
  assert.equal(prompts[1].model,"document-reader");
  assert.doesNotMatch(JSON.stringify(prompts[1]),/hiking|example-key/);
});
test("QR cancellation and expired pairing do not grant access",async t=>{
  const {command,post,runtime}=await fixture(t);
  const {job}=await command("wx",{choice,credentials});
  await command("cancel",{job});
  assert.equal((await post("/control",{op:"poll",job})).status,400);
  const result=await command("qq",{choice,credentials,appId:"12345",secret:"example"});
  runtime.chat.qq.config.expires=0;
  await runtime.chat.qq.handle(message("/pair "+result.pair));
  assert.equal((await command("status")).paired,false);
  assert.ok(!await runtime.chat.profiles.qqAccess(runtime.db));
});

test("same-owner backup and restored spaces survive a second channel",async t=>{
  const {add,login,manage,post,runtime}=await fixture(t);
  await add("wx");
  await login("wx");
  const verified=async(op,body)=>{
    const challenge=await post("/api/manage",{op,...body});
    assert.equal(challenge.status,202);
    const code=(await runtime.chat.issuePrivateCode({},true)).match(/AX-[A-Z0-9-]+/)[0];
    return manage(op,{...body,code});
  };
  await manage("setting",{key:"memory",value:true});
  await manage("note",{text:"I like reading."});
  let r=await verified("backup",{attachments:false});
  const parts=[];
  while(!r.done){
    parts.push(r.part);
    r=await manage("backupNext",{id:r.id,index:r.index+1});
  }
  const sum=parts.reduce((last,part)=>digest([last,part]),"");
  const restore=async()=>{
    const {id}=await verified("restore",{header:parts[0].value,length:parts.length,sum});
    for(let index=1;index<parts.length;index++)await manage("restorePart",{id,index,part:parts[index]});
    await manage("restoreFinish",{id});
    return id;
  };
  const old=await restore();
  await add("qq",true);
  await login("qq");
  const spaces=await manage("spaces");
  assert.ok(spaces.spaces[0].channels.QQ);
  assert.notEqual(spaces.owner,parts[0].value.owner);
  assert.ok(spaces.current.accepted.some(o=>o.owner===parts[0].value.owner&&!o.shared));
  const next=await restore();
  await verified("switchSpace",{id:old});
  await login("wx");
  assert.match(JSON.stringify(await manage("summary")),/reading/);
  await verified("switchSpace",{id:next});
  await login("qq");
  assert.match(JSON.stringify(await manage("summary")),/reading/);
});

for(const keep of [false,true])test("restart backup keep="+keep,async t=>{
  const {add,login,manage,post,runtime,command}=await fixture(t);
  await add("wx",false,keep);
  await login("wx");  const verified=async(op,body)=>{
    const challenge=await post("/api/manage",{op,...body});
    assert.equal(challenge.status,202);
    const code=(await runtime.chat.issuePrivateCode({},true)).match(/AX-[A-Z0-9-]+/)[0];
    return manage(op,{...body,code});
  };
  await manage("setting",{key:"memory",value:true});
  await manage("note",{text:"I like reading."});
  let r=await verified("backup",{attachments:false});
  const parts=[];
  while(!r.done){
    parts.push(r.part);
    r=await manage("backupNext",{id:r.id,index:r.index+1});
  }
  const sum=parts.reduce((last,part)=>digest([last,part]),"");
  await runtime.close();
  if(keep)await command("resume");else await add("wx");
  await login("wx");
  const ownerSame=(await manage("spaces")).owner===parts[0].value.owner;
  const body={op:"restore",header:parts[0].value,length:parts.length,sum};
  let res=await post("/api/manage",body);
  if(res.status===202){
    const code=(await runtime.chat.issuePrivateCode({},true)).match(/AX-[A-Z0-9-]+/)[0];
    res=await post("/api/manage",{...body,code});
  }
  assert.ok(ownerSame);
  assert.equal(res.status,200);
  if(res.status===200){
    const {id}=await res.json();
    for(let index=1;index<parts.length;index++)await manage("restorePart",{id,index,part:parts[index]});
    await manage("restoreFinish",{id});
  }
});
test("cross-platform commands",async t=>{
 const {add,login,manage,command,runtime}=await fixture(t);
 await add("wx");await add("qq",true);await login("qq");
 await manage("setting",{key:"memory",value:true});
 await command("update",{choice,extras:{speechModel:"test-tts"}});
 const turn=async(qq,text)=>{
  const main=runtime.chat,chat=qq?main.qq.chat:main;
  const state=qq?await main.qq.load():await runtime.db.get("state");
  const replies=[];
  chat.send=async(_,txt)=>{replies.push(txt);return crypto.randomUUID()};
  const profile=await chat.prepareProfile(state);
  await chat.processMessage(state,{text},crypto.randomUUID(),{},profile);return replies.join(" ");
 };
 assert.match(await turn(false,"/words add orchard, zephyr"),/2 unique/);
 assert.match(await turn(true,"/words add cherry, pear"),/still open/);
 assert.match(await turn(true,"confirm import"),/Added 2/);
 assert.match(await turn(false,"confirm import"),/no current/);
 assert.match(await turn(true,"/words list"),/orchard, zephyr/);
 await turn(true,"/voice auto");
 let channels=(await manage("channels")).channels;
 assert.equal(channels.WeChat.values.speech,"manual");
 assert.equal(channels.QQ.values.speech,"auto");
 await manage("channel",{platform:"WeChat",revision:channels.WeChat.revision,
    values:{...channels.WeChat.values,morningTime:"07:21"},secondary:{speech:"replies",native:false,revision:channels.QQ.revision}});
 channels=(await manage("channels")).channels;
 assert.equal(channels.WeChat.values.speech,"manual");
 assert.equal(channels.QQ.values.speech,"replies");
 assert.equal(channels.QQ.values.native,false);
 assert.equal(channels.WeChat.values.native,undefined);
 assert.equal((await runtime.db.get("state")).nativeVoice,undefined);
 assert.equal((await runtime.chat.qq.load()).nativeVoice,false);
 assert.equal(channels.QQ.values.morningTime,"07:21");
});
for(const platform of ["wx","qq"])test(platform+" alone supports growth, companion and clean media defaults",async t=>{
  const {add,login,manage,command,post,runtime,prompts}=await fixture(t);
  const status=await add(platform);
  assert.equal(status.shared,false);
  await login(platform);
  const extras=Object.fromEntries(["audioModel","imageModel","speechModel","pdfModel","voice","visionModel"].map(k=>[k,"undefined"]));
  const next=await command("update",{choice,extras:{...extras,speaking:true,companion:true}});
  assert.doesNotMatch(JSON.stringify(next),/undefined/);
  assert.equal(next.features.pdf,"");
  assert.equal(next.features.speech,false);
  assert.equal(next.features.draw,false);
  await manage("setting",{key:"memory",value:true});
  const summary=await manage("summary");
  assert.equal(summary.shared,false);
  assert.equal(summary.qqOnly,platform==="qq");
  assert.ok(summary.companion&&summary.speaking);
  await manage("companion");await manage("speaking");
  await manage("speakingPause",{value:true});
  assert.deepEqual(Object.keys((await manage("channels")).channels),[platform==="qq"?"QQ":"WeChat"]);
  const file="data:application/pdf;base64,"+Buffer.from("%PDF-demo").toString("base64");
  assert.equal((await (await post("/api/word-file",{file})).json()).reason,"pdf-disabled");
  assert.equal(prompts.length,1);
  const state=platform==="qq"?await runtime.chat.qq.load():await runtime.db.get("state");
  const chat=platform==="qq"?runtime.chat.qq.chat:runtime.chat;
  await chat.prepareProfile(state);
  const statusReply=(await chat.reply(state,"/status",{text:"/status"})).text;
  assert.doesNotMatch(statusReply,/both chats/);
  assert.ok(statusReply.includes("/help"));
  const guide=await chat.reply(state,"/help",{text:"/help"});
  assert.match(guide.text,/one-time ticket/);
  assert.ok(guide.text.includes("/setting")&&guide.text.includes("/status"));
  assert.doesNotMatch(guide.text,/\/(?:words|tasks|voice|vision|time|resume|pause|memory|media)\b/);
  assert.equal(guide.signIn,undefined);
  assert.equal(prompts.length,1);
});

test("server-side scan, gateway verification and single-use handoff never expose AppSecret",async t=>{
  const {runtime,command,post}=await fixture(t);
  const {scanner}=await import("./qq-scan.js");
  let cb;
  runtime.scanner=scanner(async()=>handlers=>{cb=handlers;return ()=>{}});
  const {id}=await command("qqScan",{consent:true});
  await cb.onQrDisplayed("https://q.qq.com/test");
  assert.match((await command("qqScanPoll",{scanId:id})).image,/^data:image\/png/);
  cb.onSuccess([{appId:"12345",appSecret:"example-secret"}]);
  const result=await command("qqScanPoll",{scanId:id});
  assert.ok(result.ready);
  const paired=await command("qq",{scanId:id,choice,credentials});
  assert.ok(paired.pair);
  assert.doesNotMatch(JSON.stringify([result,paired]),/example-secret/);
  assert.equal((await post("/control",{op:"qqScanPoll",scanId:id})).status,400);
});

test("renewal through the owner chat revokes the original code but never replaces a binding",async t=>{
  const {runtime,add,command}=await fixture(t);
  await add("wx");
  const {pair}=await command("qq",{appId:"12345",secret:"example",join:true});
  const chat=runtime.chat,wx=await runtime.db.get("state"),sent=[];
  chat.env.ALEX_INSTANCE=undefined; // exercise the Worker command, local pairing uses the console
  chat.send=async(_,text)=>{sent.push(text);return "ok"};
  await chat.processMessage(wx,{text:"/qqpair"},"owner-command",{},await chat.prepareProfile(wx));
  const next=sent[0].match(/\/pair ([0-9a-f]{24})/)[1];
  assert.notEqual(pair,next);
  assert.doesNotMatch(JSON.stringify(await runtime.db.get("state")),new RegExp(next));
  await chat.qq.handle(message("/pair "+pair));
  assert.equal((await command("status")).paired,false);
  await chat.qq.handle(message("/pair "+next));
  assert.equal((await command("status")).shared,true);
  assert.match(await chat.qq.renew(),/already bound/);
  assert.ok(await chat.profiles.qqAccess(runtime.db));
});

test("independent PDF endpoint only receives its key, no implicit transfer on provider switch",async t=>{
  const pdf={base:"https://separate.invalid/v1",key:"reader-key",model:"reader",consent:true};
  let calls=0;
  const {runtime,add,command,login,manage,post}=await fixture(t,options=>{
    assert.equal(options.headers.Authorization,"Bearer reader-key");
    assert.equal(JSON.parse(options.body).model,"reader");
    calls++;
    return Response.json({output_text:'["orchard"]'});
  });
  await add("wx");await login("wx");
  await manage("setting",{key:"memory",value:true});
  assert.equal((await post("/control",{op:"update",choice,services:{pdf:{...pdf,consent:false}}})).status,400);
  const changed=await command("update",{choice,services:{pdf}});
  assert.doesNotMatch(JSON.stringify(changed),/reader-key|example-key/);
  assert.match(changed.features.pdf,/separate.invalid/);
  assert.equal(calls,0);
  const file="data:application/pdf;base64,"+Buffer.from("%PDF-test").toString("base64");
  assert.equal((await post("/api/word-file",{file})).status,200);
  assert.equal(calls,1);
  await command("update",{choice,services:{pdf:null}});
  assert.equal(runtime.chat.env.AI,undefined);
});

for(const side of ["wx","qq"])test("single-channel companion sends once via "+side,async t=>{
  const {checkCompanion}=await import("./companion.js");
  const now=Date.parse("2026-12-15T04:00:00Z");
  t.mock.method(Date,"now",()=>now);
  const {runtime,add,command,manage,login}=await fixture(t);
  await add(side);await login(side);
  await manage("setting",{key:"memory",value:true});
  await command("update",{choice,extras:{companion:true}});
  const chat=runtime.chat;
  const saved=await manage("companion");
  await manage("setCompanion",{revision:saved.revision,values:{...saved.values,news:false,smart:false},resume:false});
  const key=side==="wx"?"state":chat.qq.key;
  const state=await runtime.db.get(key);
  await runtime.db.put(key,{...state,active:true,lastChatAt:now-2*3600000});
  const scope=chat.profiles.binding;
  await runtime.db.put("companion:"+scope,{values:{news:false,smart:false},plan:{date:"2026-12-15",times:[now]}});
  const sent=[];
  chat.send=async()=>{sent.push("wx");return "test"};
  if(chat.qq)chat.qq.chat.send=async()=>{sent.push("qq");return "test"};
  await checkCompanion(chat,now);
  await checkCompanion(chat,now);
  assert.deepEqual(sent,[side]);
});

if(process.env.ALEX_BROWSER_TEST)for(const channel of ["wx","qq"])test("Edge saves untouched "+channel+" settings without enabling media",async t=>{
  const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
  const {runtime,add,authorize,prompts}=await fixture(t);
  await add(channel);
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:channel==="wx"?390:1366,height:820}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(authorize());
  await page.click("#prefs");
  const inputs=await page.locator("#mediaOptions input:not([type=checkbox])").evaluateAll(list=>list.map(e=>e.value));
  assert.equal(inputs.length,6);
  assert.ok(inputs.every(v=>!v));
  await page.click("#bind");
  await page.waitForSelector("#details",{state:"hidden"});
  assert.equal(runtime.chat.env.TTS_MODEL,"disabled");
  assert.equal(runtime.chat.env.IMAGE_MODEL,"disabled");
  assert.equal(runtime.chat.env.AI,undefined);
  assert.equal(prompts.length,1);
  assert.deepEqual(errors,[]);
});

for(const channel of ["wx","qq"])test("device approval requires the bound "+channel+" chat and can be redeemed only once",async t=>{
  const {runtime,add,command,post,prompts}=await fixture(t);
  await add(channel);
  const main=runtime.chat,chat=channel==="wx"?main:main.qq.chat;
  const state=channel==="wx"?await runtime.db.get("state"):await main.qq.load();
  const profile=await chat.prepareProfile(state);
  const {id,code}=await command("deviceStart");
  const text="/approve "+code;
  const poll=()=>command("devicePoll",{request:id});
  assert.ok(!(await poll()).ticket);
  await chat.reply(state,text,{text,quote:{context:{text:"confirmation"}}},"quote",profile);
  assert.ok(!(await poll()).ticket);
  const sent=[];
  chat.send=async(_,msg)=>{sent.push(msg);return "ok"};
  await chat.processMessage(state,incoming(channel,text),"verify-device",{},profile);
  assert.match(sent[0],/approved/);
  assert.equal(prompts.length,1);
  assert.ok(!JSON.stringify(await runtime.db.get("state")).includes(code));
  const {ticket}=await poll();
  assert.match(ticket,/^ALX1/);
  assert.equal((await post("/control",{op:"devicePoll",request:id})).status,400);
  assert.equal((await post("/api/login",{ticket})).status,200);
  assert.equal((await post("/api/login",{ticket})).status,401);
});
for(const channel of ["wx","qq"])test("desktop consent and revocation through "+channel,async t=>{
  const {add,post,ask,runtime,login,command}=await fixture(t);
  await add(channel,false,channel==="wx");
  const chat=channel==="wx"?runtime.chat:runtime.chat.qq.chat;
  const state=channel==="wx"?await runtime.db.get("state"):await runtime.chat.qq.load();
  const profile=await chat.prepareProfile(state);
  const go=(op,request)=>ask("/desktop",{op,request});
  assert.equal((await post("/desktop",{op:"start"},{"x-admin":""})).status,403);
  assert.deepEqual(await go("resume"),{});
  const {code,id}=await go("start");
  assert.match(code,/^[a-f0-9]{40}$/);
  assert.deepEqual(await go("poll",id),{});
  const text="/approve "+code;
  const sent=[];
  chat.send=async(_,msg)=>{sent.push(msg);return "ok"};
  await chat.processMessage(state,incoming(channel,text),"desktop-new",{},profile);
  assert.match(sent[0],/approved/);
  assert.ok(!JSON.stringify(await runtime.db.get("state")).includes(code));
  const {session}=await go("poll",id);
  assert.match(session,/^[0-9a-f]{64}$/);
  const read=token=>post("/api/manage",{op:"summary"},{"x-private":token});
  assert.equal((await read(session)).status,200);
  if(channel==="wx"){
    await runtime.close();
    await command("resume");
  }
  const next=await go("resume");
  assert.notEqual(next.session,session);
  assert.equal((await read(session)).status,401);
  await login(channel);
  assert.equal((await read(next.session)).status,200);
  const headers={"x-private":next.session};
  const update=await post("/api/manage",{op:"setting",key:"learning",value:false},headers);
  assert.equal(update.status,200);
  assert.equal((await (await read(next.session)).json()).learningOff,true);
  assert.equal((await post("/api/manage",{op:"setting",key:"memory",value:false},headers)).status,202);
  assert.equal((await post("/api/logout",{devices:true})).status,200);
  assert.equal((await read(next.session)).status,401);
  assert.deepEqual(await go("resume"),{});
  assert.equal(await runtime.chat.profiles.confirmDesktop(code),false);
});
test("refresh accepts only the existing app and WeChat owner",async t=>{
  const {runtime,add,command,post}=await fixture(t);
  await add("wx");await add("qq",true);
  const {instance}=runtime.values;
  assert.equal((await post("/control",{op:"refreshQQ",appId:"12346",secret:"new-secret"})).status,400);
  assert.ok((await command("refreshQQ",{appId:"12345",secret:"new-secret"})).paired);
  const {job}=await command("refreshWX");
  assert.ok((await command("poll",{job})).shared);
  assert.equal(runtime.values.instance,instance);
  assert.equal(runtime.values.qq.appSecret,"new-secret");
});

for(const side of ["wx","qq"])test("scheduled tasks work with just "+side+" in the console",async t=>{
  let now=Date.parse("2026-12-21T10:00:00+08:00");
  t.mock.method(Date,"now",()=>now);
  const {runtime,add,prompts}=await fixture(t);
  await add(side);
  const main=runtime.chat,channel=side==="wx"?main:main.qq.chat;
  const state=side==="wx"?await runtime.db.get("state"):await main.qq.load();
  const sent=[];
  channel.send=async(_,msg)=>{sent.push(msg);return "ok"};
  const profile=await channel.prepareProfile(state);
  assert.equal(state.memoryOff,true);
  await channel.processMessage(state,{text:"Remind me in 10 minutes to read"},"create",{},profile);
  assert.match(sent[0],/#1 read .*10:10/);
  now+=10*60000;
  for(let i=0;i<2;i++)await main.fetch(new Request("https://internal/tick"));
  assert.deepEqual(sent.slice(1),["A quick reminder: read"]);
  assert.equal(prompts.length,1);
});

test("first binding retains media settings and active diagnostics never read back secrets or generate on open",async t=>{
  const {command,runtime,prompts,post}=await fixture(t);
  const scan=await command("wx",{credentials,choice,extras:{speechModel:"speak",voice:"demo",companion:true},
    services:{image:{base:"https://separate.invalid/v1",model:"paint",key:"fixture-media-key",consent:true}}});
  await command("poll",{job:scan.job});
  const count=prompts.length;
  const live=await command("diagnose",{scope:"live"});
  assert.equal(prompts.length,count);
  assert.equal(live.channels[0].audio,false);
  assert.equal(live.channels[1].mode,"missing");
  assert.equal(live.rows.find(r=>r.key==="image").host,"separate.invalid");
  assert.equal(live.rows.find(r=>r.key==="speech").model,"speak");
  assert.doesNotMatch(JSON.stringify(live),/wx-demo|example-key|fixture-media-key/);
  assert.notEqual(runtime.chat.env.ALEX_COMPANION,"on");
  const run={op:"probeFeature",key:"chat",consent:true,ticket:live.ticket};
  assert.equal((await (await post("/control",run)).json()).mode,"passed");
  assert.equal(prompts.length,count+1);
  assert.doesNotMatch(JSON.stringify(prompts.at(-1)),/Sky|wx-owner|fixture-media/);
  await command("stop");
  assert.equal((await post("/control",run)).status,400);
  assert.equal((await command("diagnose",{scope:"live"})).channels[0].mode,"stopped");
});

if(process.env.ALEX_BROWSER_TEST)test("feature dialog separates free checks, sample confirmation, editing and delivery",async t=>{
  const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
  const {authorize,prompts}=await fixture(t);
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:720},colorScheme:"dark"});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(authorize());
  await page.click("#openChecks");
  assert.equal(await page.locator("#checkRows .checkRow").count(),6);
  await page.click("#checkSettings");
  await page.fill("#base",credentials.base);
  await page.fill("#key",credentials.key);
  await page.fill("#model",credentials.model);
  await page.check("#agree");
  await page.click("#openChecks");
  await page.waitForSelector("[data-check=speech] [data-mode=test]");
  assert.equal(await page.locator("#checkAll:visible").count(),1);
  assert.equal(await page.locator("#useChecks:visible").count(),0);
  assert.equal(await page.locator("#checkCommands .copy-action").count(),0);
  await page.click("#checkClose");
  await page.click("#wechat");
  await page.click('[data-view="desktop"]');
  await page.fill("#service",credentials.base);
  await page.fill("#accessKey",credentials.key);
  await page.fill("#modelName",credentials.model);
  await page.check("#accept");
  await page.click("#bind");
  await page.waitForSelector('[data-check=speech] [data-mode=test]');
  assert.match(await page.innerText('[data-check=speech]'),/尝试复用主模型/);
  assert.equal(await page.locator("#checkRows button").count(),0);
  assert.equal(prompts.length,0);
  assert.ok(await page.locator("#checkBody").evaluate(e=>e.scrollWidth===e.clientWidth));
  await page.click("#checkClose");
  assert.equal(prompts.length,0);
  await page.click("#setupChecks");
  await page.click("#checkAll");
  await page.waitForSelector("#checkAll",{state:"hidden"});
  assert.equal(prompts.length,4);
  assert.match(await page.innerText("#checkSummary"),/2 \/ 6/);
  assert.equal(await page.locator("#checkRows [data-mode=failed]").count(),2);
  assert.equal(await page.locator("#checkRows [data-mode=uncertain]").count(),2);
  await page.click("#useChecks");
  assert.equal(await page.inputValue("#pdfModel"),"demo");
  assert.equal(await page.inputValue("#speechModel"),"");
  assert.equal(await page.inputValue("#imageModel"),"");
  await page.fill("#modelName","changed");
  await page.click("#bind");
  await page.click("#useChecks");
  assert.equal(await page.inputValue("#pdfModel"),"");
  assert.equal(prompts.length,4);
  await page.click("#bind");
  await page.waitForSelector("#successBox");
  await page.click("#close");
  await page.emulateMedia({colorScheme:"light"});
  await page.setViewportSize({width:1200,height:740});
  await page.click("#openChecks");
  await page.waitForSelector('[data-check=speech] [data-mode=missing]');
  assert.match(await page.innerText("#checkChannels"),/听原声/);
  assert.equal(await page.locator("#checkCommands .copy-action").count(),3);
  assert.equal(await page.locator("[data-mode=passed]").count(),0);
  await page.click("#checkAll");
  await page.waitForSelector("#checkAll",{state:"hidden"});
  await page.click("#checkClose");
  await page.waitForFunction(()=>document.querySelector("#platformHint").textContent.includes("上次实测"));
  await page.evaluate(()=>refresh());
  assert.match(await page.innerText("#platformHint"),/上次实测.*通过/);
  assert.deepEqual(errors,[]);
});
