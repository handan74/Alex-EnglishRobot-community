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

async function fixture(t,reader,capable=false,remote=false){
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
      if(prompts.research){
        const plan={name:"research",arguments:JSON.stringify({mode:"brief",query:"space missions",focus:"Space missions",frequency:"daily",time:"10:15"})};
        const message=prompts.at(-1).tools?{tool_calls:[{type:"function",function:plan}]}:{content:'[{"index":0,"summary":"A new moon mission was announced."}]'};
        return Response.json({choices:[{message}]});
      }
      const photo=Array.isArray(prompts.at(-1).messages.at(-1).content);
      return Response.json({choices:[{message:{content:capable&&photo?"blue":"See you soon!"}}]});
    }
    if(u.hostname==="model.invalid"&&u.pathname==="/v1/responses"){
      prompts.push(JSON.parse(opts.body));
      if(capable&&prompts.at(-1).input[0].content[0].type==="input_audio")return Response.json({output_text:"two"});
      return Response.json({output_text:JSON.stringify(["orchard","zephyr","orchard"])});
    }
    if(prompts.research&&u.hostname==="news.google.com"){
      assert.equal(opts.headers.Authorization,undefined);
      return new Response("<rss><channel><item><title>New mission to the moon</title><source>Sky News</source><link>https://news.google.com/rss/articles/abcdefghijklmnopqrstuvw</link><pubDate>"+new Date(Date.now()).toUTCString()+"</pubDate></item></channel></rss>");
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
  const service=await start(root,{remote});
  const {server,origin,runtime,authorize}=service;
  t.after(async()=>{
    server.closeAllConnections();
    await service.retire();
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
  const switchBot=async data=>{admin=(await ask("/bots",data)).admin};
  return {command,manage,add,runtime,login,ask,post,root,sockets,prompts,authorize,switchBot,service,get admin(){return admin}};
}

test("a temporary robot name stays in memory",async t=>{
  const {ask,add,root}=await fixture(t);
  await add("wx");
  await ask("/bots",{op:"rename",from:"main",to:"main",label:"临时练习"});
  assert.equal((await ask("/init",{})).botLabel,"临时练习");
  assert.deepEqual(readdirSync(root),[]);
});

test("switching robots keeps the first listener alive and isolates settings and authorization",async t=>{
  const {command,add,ask,post,switchBot,runtime,service}=await fixture(t);
  await add("wx",false,true);
  const first=await command("status");
  const original=runtime.dir;
  assert.equal((await post("/bots",{op:"select",from:"main",to:"../"})).status,400);
  assert.equal((await post("/bots",{op:"create",from:"main"},{"x-admin":"wrong"})).status,403);
  await switchBot({op:"create",from:"main"});
  const {bot}=await ask("/init",{});
  assert.match(bot,/^[a-f0-9]{32}$/);
  assert.equal((await command("status")).saved,false);
  assert.equal((await command("status")).background,true);
  assert.notEqual(service.runtime.dir,original);
  assert.equal(runtime.running,true);
  assert.equal((await post("/bots",{op:"select",from:"main",to:"main"})).status,400);
  assert.equal((await post("/bots",{op:"create",from:bot})).status,400);
  const second=await command("qq",{choice,credentials,appId:"34567",secret:"second-secret",persist:true});
  assert.ok(second.qq&&!second.wx);
  assert.notEqual(second.runId,first.runId);
  await ask("/bots",{op:"rename",from:bot,to:"main",label:"A"});
  await ask("/bots",{op:"rename",from:bot,to:bot,label:"B"});
  const list=await ask("/bots",{op:"list"});
  assert.equal(list.bots.find(b=>b.id==="main").label,"A");
  assert.equal(list.bots.find(b=>b.id===bot).label,"B");
  assert.equal((await ask("/init",{})).botLabel,"B");
  assert.equal(list.bots.length,2);
  assert.doesNotMatch(JSON.stringify(list),/second-secret|wx-demo|example-key/);
  await switchBot({op:"select",from:bot,to:"main"});
  assert.equal((await command("status")).runId,first.runId);
  assert.equal(service.runtime.dir,original);
  assert.equal((await ask("/init",{})).botLabel,"A");
  assert.ok(!(await command("status")).qq);
  await switchBot({op:"select",from:"main",to:bot});
  assert.equal((await command("status")).runId,second.runId);
});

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
  assert.equal(await page.locator("#checkRows button").count(),4);
  assert.equal(await page.isVisible("#checkChoices"),false);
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
  await page.waitForSelector("#checkDigest");
  await page.evaluate(()=>refresh());
  assert.match(await page.innerText("#checkDigest"),/上次实测.*通过/);
  assert.equal(await page.isVisible("#platformHint"),false);
  await page.click("#toggle");
  await page.waitForSelector("#checkDigest",{state:"hidden"});
  await page.click("#toggle");
  await page.waitForFunction(()=>document.querySelector("#toggle").textContent==="停止收信");
  assert.equal(await page.isVisible("#checkDigest"),false);
  assert.deepEqual(errors,[]);
});

test("new media permissions apply to the first channel only at creation, never override a later refusal",async t=>{
  const {command,runtime,login,manage}=await fixture(t);
  const scan=await command("wx",{credentials,choice,persist:true,extras:{initialAudio:true,initialVision:true}});
  await command("poll",{job:scan.job});
  const current=()=>runtime.db.get("state");
  assert.equal((await current()).voiceOff,false);
  assert.equal((await current()).visionOff,false);
  assert.equal((await current()).memoryOff,true);
  await login("wx");
  const wx=(await manage("channels")).channels.WeChat;
  await manage("channel",{platform:"WeChat",revision:wx.revision,values:{...wx.values,voice:false,vision:false}});
  await command("stop");await command("start");
  assert.equal((await current()).voiceOff,true);
  assert.equal((await current()).visionOff,true);
});

test("QQ-only first run honors each media choice without opting into memory",async t=>{
  const {command,runtime}=await fixture(t);
  const status=await command("qq",{credentials,choice,extras:{initialVision:true,initialAudio:false},appId:"34567",secret:"test-qq"});
  await runtime.chat.qq.handle(message("/pair "+status.pair));
  const qq=await runtime.chat.qq.load();
  assert.equal(qq.voiceOff,true);
  assert.equal(qq.visionOff,false);
  assert.equal(qq.memoryOff,true);
});

if(process.env.ALEX_BROWSER_TEST)test("first setup offers only verified input permissions, opt-in survives binding and repeat tests stay read-only",async t=>{
  const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
  const {authorize,runtime,prompts}=await fixture(t,null,true);
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:720},colorScheme:"dark"});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(authorize());
  await page.click("#wechat");
  await page.click('[data-view="desktop"]');
  await page.fill("#service",credentials.base);
  await page.fill("#accessKey",credentials.key);
  await page.fill("#modelName",credentials.model);
  await page.check("#accept");
  let denied=0;
  await page.route("**/control",route=>{
    if(route.request().postDataJSON().op!=="probeFeature")return route.continue();
    denied++;
    return route.fulfill({json:{mode:"failed",status:401}});
  });
  await page.click("#setupChecks");
  await page.click("#checkAll");
  await page.waitForSelector('[data-check=chat] [data-mode=failed]');
  assert.equal(denied,1);
  assert.equal(await page.locator('[data-mode=skipped]').count(),5);
  assert.equal(await page.isVisible("#useChecks"),false);
  await page.click("#checkSettings");
  await page.unroute("**/control");
  await page.click("#setupChecks");
  await page.waitForSelector("#checkAll:enabled");
  assert.equal(prompts.length,0);
  await page.click("#checkAll");
  await page.waitForSelector("#enable-audio");
  assert.equal(await page.isChecked("#enable-audio"),false);
  assert.equal(await page.isChecked("#enable-vision"),false);
  assert.ok(await page.locator("#checkBody").evaluate(e=>e.scrollWidth<=e.clientWidth));
  const probes=[];
  page.on("request",req=>{
    if(!req.url().endsWith("/control"))return;
    const body=req.postDataJSON();
    if(body.op==="probeFeature")probes.push(body.key);
  });
  await page.click("[data-check=speech] button");
  assert.equal(await page.evaluate(()=>document.activeElement.id),"speechModel");
  await page.fill("#speechModel","another");
  await page.click("#setupChecks");
  await page.waitForSelector("#checkAll:enabled");
  assert.match(await page.innerText("#checkSummary"),/复用 4 项/);
  await page.click("#checkAll");
  await page.waitForSelector("#enable-audio");
  assert.deepEqual(probes,["speech","image"]);
  await page.click("[data-check=image] button");
  await page.fill("#accessKey","new-example-key");
  await page.click("#setupChecks");
  await page.waitForSelector("#checkAll:enabled");
  assert.equal(await page.locator("#checkRows [data-mode=passed]").count(),0);
  await page.click("#checkAll");
  await page.waitForSelector("#enable-vision");
  assert.equal(probes.length,8);
  await page.check("#enable-audio");
  await page.click("#onlyText");
  assert.match(await page.innerText("#checkHint"),/仅开启文字/);
  assert.equal(await page.inputValue("#pdfModel"),"");
  await page.click("#setupChecks");
  await page.click("#checkAll");
  await page.waitForSelector("#enable-audio");
  await page.check("#enable-audio");
  await page.click("#useChecks");
  assert.match(await page.innerText("#checkHint"),/原声听音/);
  assert.doesNotMatch(await page.innerText("#checkHint"),/看图/);
  await page.click("#bind");
  await page.waitForSelector("#successBox");
  await page.click("#close");
  const state=()=>runtime.db.get("state");
  assert.equal((await state()).visionOff,true);
  assert.equal((await state()).voiceOff,false);
  await page.click("#openChecks");
  await page.click("#checkAll");
  await page.waitForSelector("#checkAll",{state:"hidden"});
  assert.equal(await page.isVisible("#checkChoices"),false);
  await page.click("#checkClose");
  await page.waitForSelector("#checkDigest");
  assert.equal((await state()).visionOff,true);
  assert.equal((await state()).voiceOff,false);
  assert.deepEqual(errors,[]);
});

const testMp3=()=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  return Buffer.concat(Array(42).fill(frame));
};
const narrator={base:"https://separate.invalid/v1/audio/speech",model:"english",key:"voice-key",voice:"demo-speaker",consent:true};

for(const remote of [false,true])test("speech pipeline and restart without cloud · "+(remote?"server":"desktop"),async t=>{
  const calls=[];
  const {command,add,runtime}=await fixture(t,opts=>{
    calls.push([opts.headers.Authorization,JSON.parse(opts.body)]);
    return new Response(testMp3());
  },false,remote);
  await add("wx",false,true);
  await add("qq",true);
  const turn=async(qq,text,refuse=false)=>{
    const chat=qq?runtime.chat.qq.chat:runtime.chat,items=[],messages=[];
    const state=qq?await runtime.chat.qq.load():await runtime.db.get("state");
    chat.upload=async(_,bytes,audio,duration)=>{
      assert.ok(audio);
      if(duration&&refuse)throw Error("native refused");
      items.push({bytes,duration});
      return {file_info:"test"};
    };
    chat.sendItem=async()=>crypto.randomUUID();
    chat.send=async(_,text)=>{messages.push(text);return crypto.randomUUID()};
    const profile=await chat.prepareProfile(state);
    await chat.processMessage(state,{text},crypto.randomUUID(),{},profile);
    return {items,messages};
  };
  assert.match((await turn(false,"你能给我发条语音吗？")).messages.join(" "),/disabled.*text-to-speech/i);
  assert.equal(calls.length,0);
  await command("update",{choice,services:{speech:narrator}});
  for(const step of [1,2]){
    if(step===2){await runtime.close();await command("resume")}
    const report=await command("diagnose",{scope:"live"});
    assert.equal(report.remote,remote);
    assert.equal(runtime.values.services.speech.API_BASE,"https://separate.invalid/v1");
    const probe=await command("probeFeature",{ticket:report.ticket,key:"speech",consent:true});
    assert.deepEqual(Buffer.from(probe.sample,"base64"),testMp3());
    assert.ok(probe.duration>0);
    const wx=await turn(false,"用语音读一下：Good morning!");
    assert.deepEqual(wx.items[0]?.bytes,testMp3());
    const qq=await turn(true,"Could you send me a voice message saying Good morning!");
    assert.ok(qq.items[0]?.duration>0);
    assert.equal(qq.items[0].bytes.toString("ascii",1,10),"#!SILK_V3");
    assert.deepEqual((await turn(true,"/say Good morning!",true)).items[0].bytes,testMp3());
    const live=await command("diagnose",{scope:"live"});
    assert.deepEqual(live.channels.map(c=>c.lastSpeech.stage),["submitted","fallback-upload"]);
    assert.doesNotMatch(JSON.stringify(live),/Good morning|voice-key/);
    assert.equal(calls.length,4*step);
    for(const [auth,body] of calls){
      assert.equal(auth,"Bearer voice-key");
      assert.deepEqual(body,{model:"english",voice:"demo-speaker",input:"Good morning!",response_format:"mp3"});
    }
  }
});

test("speech requests are distinct from listening, negation, and capability questions",async()=>{
  const {naturalAction}=await import("./actions.js");
  for(const text of ["给我发个语音吧","请用语音回复我","Can you send me a voice message?","Please reply with a voice note.","发一条语音消息","Could you send me a voice memo?"]){
    assert.match(naturalAction(text)?.command||"",/^\/say /,text);
  }
  for(const text of ["别给我发语音","Can you understand voice messages?","Don't send me a voice note.","How can I send a voice message?","Send me a voice note saying hello, just kidding"]){
    assert.ok(!naturalAction(text)?.command?.startsWith("/say "),text);
  }
});

if(process.env.ALEX_BROWSER_TEST)test("one speech sample plays without a second request and disappears on close",async t=>{
  const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
  let calls=0;
  const {authorize,add,command}=await fixture(t,()=>{calls++;return new Response(testMp3())});
  await add("wx");
  await command("update",{choice,services:{speech:narrator}});
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:720},colorScheme:"dark"});
  page.setDefaultTimeout(7000);
  await page.goto(authorize());
  await page.click("#openChecks");
  await page.click("#checkAll");
  await page.waitForSelector("#checkRows audio");
  await page.locator("#checkRows audio").evaluate(async a=>{await a.play();a.pause()});
  assert.equal(calls,1);
  assert.ok(await page.locator("#checkBody").evaluate(e=>e.scrollWidth<=e.clientWidth));
  await page.click("#checkClose");
  await page.waitForSelector("#checkRows audio",{state:"detached"});
  assert.equal(calls,1);
});

function lifeAPI({ask,post,switchBot},id="main"){
  const data=action=>({action,from:id,to:id});
  const review=action=>ask("/bots",{op:"previewLife",...data(action)});
  const confirm=({ticket,action,confirm})=>({op:"confirmLife",ticket,...data(action),accept:true,confirm});
  return {review,confirm,act:async action=>switchBot(confirm(await review(action))),
    reject:async d=>assert.equal((await post("/bots",d)).status,400)};
}
for(const remote of [false,true])test("lifecycle · stop, preserve, restore and delete only the selected robot · "+remote,async t=>{
  const f=await fixture(t,null,false,remote);
  const {ask,add,command,switchBot,root,service}=f;
  const {review,confirm,act,reject}=lifeAPI(f);
  await add("wx",false,true);
  await add("qq",true);
  const r=await review("toggle");
  assert.equal(r.server,remote);
  assert.ok(r.wx&&r.qq&&r.saved);
  assert.doesNotMatch(JSON.stringify(r),/wx-demo|example-key|test-secret/);
  assert.ok((await ask("/bots",confirm(r))).stopped);
  assert.equal((await command("status")).running,false);
  await command("update",{choice,extras:{speechModel:"voice"}});
  assert.equal((await command("status")).running,false);
  await service.runtime.close();
  await service.runtime.resume(true);
  assert.equal(service.runtime.running,false);
  await act("remove");
  const list=await ask("/bots",{op:"list"});
  assert.notEqual(list.current,"main");
  assert.ok(list.bots.find(b=>b.id==="main").parked);
  await switchBot({op:"restore",from:list.current,to:"main"});
  assert.ok((await command("status")).saved);
  await command("resume");
  const original=service.runtime;
  await switchBot({op:"create",from:"main"});
  const id=(await ask("/bots",{op:"list"})).current;
  await add("wx",false,true);
  const other=service.runtime;
  await switchBot({op:"select",from:id,to:"main"});
  const preview=await review("destroy");
  await reject({...confirm(preview),confirm:"wrong"});
  await reject(confirm(preview));
  const next=await review("destroy");
  await reject({...confirm(next),to:id});
  await reject({...confirm(await review("destroy")),accept:false});
  const stale=await review("destroy");
  await ask("/bots",{op:"rename",from:"main",to:"main",label:"Changed"});
  await reject(confirm(stale));
  assert.ok(original.running&&other.running);
  await act("destroy");
  assert.equal(original.running,false);
  assert.ok(other.running);
  assert.ok(!readdirSync(join(root,".alex-local")).includes("console"));
  assert.ok((await ask("/bots",{op:"list"})).bots.some(b=>b.id===id&&b.running));
  await switchBot({op:"select",from:(await ask("/bots",{op:"list"})).current,to:id});
  await command("stop");
  await other.close();
  await lifeAPI(f,id).act("destroy");
  assert.equal((await command("status")).saved,false);
  assert.equal((await ask("/bots",{op:"list"})).bots.length,1);
});

test("lifecycle · temporary discard stays in memory and rejects stale approval",async t=>{
  const f=await fixture(t);
  await f.add("wx");
  const {reject,review,act,confirm}=lifeAPI(f);
  await reject({op:"previewLife",from:"main",to:"main",action:"remove"});
  const ticket=await review("destroy");
  await f.command("stop");
  await reject(confirm(ticket));
  await act("destroy");
  assert.deepEqual(readdirSync(f.root),[]);
  assert.ok(!(await f.command("status")).active);
});

test("lifecycle · unexpected files, wrong headers and cross-instance paths block erasure",async t=>{
  const {writeFileSync,unlinkSync,existsSync}=await import("node:fs");
  const f=await fixture(t);
  const {review,act,reject}=lifeAPI(f);
  await f.add("wx",false,true);
  const dir=f.runtime.dir;
  const data={op:"previewLife",action:"destroy",from:"main",to:"main"};
  assert.equal((await f.post("/bots",data,{"x-admin":"old"})).status,403);
  await reject({...data,to:"../"});
  const foreign=join(dir,"console","unrelated");
  writeFileSync(foreign,"other");
  await reject(data);
  assert.ok(existsSync(foreign)&&f.runtime.running);
  unlinkSync(foreign);
  writeFileSync(join(dir,"unrelated"),"other");
  const preview=await review("destroy");
  assert.ok(preview.confirm);
  await act("destroy");
  assert.ok(existsSync(join(dir,"unrelated")));
});

test("lifecycle · linked original can only be detached, including offline",async t=>{
  const {writeFileSync,mkdirSync,existsSync}=await import("node:fs");
  const f=await fixture(t);
  const dir=f.runtime.dir;
  mkdirSync(dir);
  writeFileSync(join(dir,"target.json"),JSON.stringify({legacy:true,linked:true,name:"alex-original"}));
  const {act,reject}=lifeAPI(f);
  for(const action of ["destroy","toggle"])await reject({op:"previewLife",from:"main",to:"main",action});
  await act("remove");
  assert.ok(!existsSync(join(dir,"target.json")));
});

if(process.env.ALEX_BROWSER_TEST)test("lifecycle · browser requires typed confirmation and returns to setup",async t=>{
  const {chromium}=await import(process.env.ALEX_BROWSER_TEST);
  const {authorize,add,runtime}=await fixture(t);
  await add("wx",false,true);
  const browser=await chromium.launch({channel:"msedge",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:760},colorScheme:"dark"});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(authorize());
  await page.click("#bots");
  await page.click(".lifeButton");
  await page.click("[data-action=destroy]");
  await page.waitForSelector(".lifeConfirm");
  assert.ok(await page.isDisabled(".lifeConfirm"));
  await page.check("#lifePanel [type=checkbox]");
  assert.ok(await page.isDisabled(".lifeConfirm"));
  await page.fill("#lifePanel [type=text]","删除 "+runtime.values.instance.slice(-6));
  assert.ok(await page.locator("#details").evaluate(e=>e.scrollWidth<=e.clientWidth));
  if(process.env.ALEX_SCREENSHOTS)await page.screenshot({path:"../../life.png"});
  await page.click(".lifeConfirm");
  await page.getByText("已清理所选机器人。").waitFor();
  await page.click("#close");
  await page.waitForSelector("#wechat");
  assert.deepEqual(errors,[]);
});

for(const side of ["wx","qq"])test("assistant briefing on a single "+side+" console with memory off",async t=>{
  let now=Date.parse("2026-12-21T10:00:00+08:00");
  t.mock.method(Date,"now",()=>now);
  const {runtime,add,prompts}=await fixture(t);
  await add(side);
  prompts.research=true;
  const main=runtime.chat,channel=side==="wx"?main:main.qq.chat;
  const sent=[];
  channel.send=async(_,msg)=>{sent.push(msg);return "ok"};
  for(const [id,text] of [["propose","每天发太空任务简报"],["confirm","go ahead"]]){
    const state=side==="wx"?await runtime.db.get("state"):await main.qq.load();
    const profile=await channel.prepareProfile(state);
    assert.equal(state.memoryOff,true);
    await channel.processMessage(state,{text},id,{},profile);
  }
  assert.match(sent[1],/Scheduled.*10:15/s);
  now+=15*60000;
  for(let i=0;i<2;i++)await main.fetch(new Request("https://internal/tick"));
  assert.equal(sent.length,3);
  assert.match(sent[2],/Sky News/);
});

test("daily workspace survives concurrent reads, disconnected clients and a subsequent profile save",async t=>{
  const {runtime,add,login,post,ask,service,admin}=await fixture(t);
  await add("wx");
  const profile=await login("wx");
  const {request}=await import("node:http");
  // Simulate a frame that disconnects halfway through sending a private request.
  await Promise.all(Array.from({length:12},()=>new Promise(resolve=>{
    const req=request(service.origin+"/api/manage",{method:"POST",headers:{"content-type":"application/json","x-admin":admin,"content-length":100,origin:service.origin}});
    req.on("error",()=>{});req.on("close",resolve);
    req.write("{");setTimeout(()=>req.destroy(),8);
  })));
  const replies=await Promise.all(Array.from({length:120},(_,i)=>post("/api/manage",{op:["summary","operations","spaces"][i%3]})));
  assert.ok(replies.every(r=>r.status===200));
  for(const r of replies)await r.arrayBuffer();
  const stats=await ask("/api/manage",{op:"operations"});
  assert.equal(stats.model,credentials.model);
  assert.ok(!JSON.stringify(stats).includes(credentials.key));
  const saved=await ask("/api/save",{revision:profile.revision,fields:{nickname:"Terry"},shareQQ:false});
  assert.equal(saved.fields.nickname,"Terry");
  assert.equal((await ask("/api/read",{})).revision,saved.revision);
  assert.equal((await post("/api/save",{revision:profile.revision,fields:{nickname:"Stale"},shareQQ:false})).status,409);
  assert.equal(runtime.running,true);
});
