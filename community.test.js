import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {makeConfig,validateTarget,modelEndpoint} from "./config.js";
import worker,{EnglishChat} from "./worker.js";

function instance(extra={}){
  const data=new Map(),writes=[];
  const storage={
    get:async k=>structuredClone(data.get(k)),
    put:async(k,v)=>{data.set(k,structuredClone(v));writes.push(structuredClone(v))},
    delete:async k=>data.delete(k), transaction:async fn=>fn(storage),setAlarm:async()=>{}
  };
  const env={...makeConfig().vars,BINDING_ID:"example",OWNER:"example",API_BASE:"https://model.invalid/v1",API_KEY:"fixture",MODEL:"example",...extra};
  const chat=new EnglishChat({storage},env);
  chat.receive=async()=>{};
  return {env,chat,storage,writes};
}

test("guide is a read-only local command, including on Workers without a private domain",async t=>{
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("Unexpected request")});
  for(const origin of ["","https://chat.example.org"]){
    const {chat}=instance({PROFILE_ORIGIN:origin});
    const state={history:[],paused:true,memoryOff:true,wordImportUntil:Date.now()+500000};
    const before=structuredClone(state);
    const help=await chat.reply(state," /HELP ",{text:" /HELP "});
    assert.match(help.text,origin?/private link/:/Cloudflare deployment settings/);
    assert.ok(help.text.includes("/setting")&&help.text.includes("/help"));
    assert.doesNotMatch(help.text,/ALX1|[\u4e00-\u9fff]/);
    assert.deepEqual(state,before);
  }
  assert.equal(network.mock.callCount(),0);
});

test("template has no external route, AI, identity, profile or provider",async()=>{
  const config=makeConfig();
  assert.deepEqual(JSON.parse(readFileSync("wrangler.jsonc")),config);
  assert.equal(config.workers_dev,false);
  assert.equal(config.preview_urls,false);
  assert.ok(!config.ai&&!config.routes&&!config.account_id);
  const {env,chat,storage}=instance();
  assert.ok(!chat.qq&&!chat.profiles);
  assert.equal((await worker.fetch(new Request("https://example.org/profile"),env)).status,404);
  await chat.alarm();
  const state=await storage.get("state");
  for (const k of ["memoryOff","learningOff","paused","visionOff","voiceOff","stickersOff"]) assert.equal(state[k],true,k);
  assert.equal(state.speechMode,"manual");
  assert.equal(config.vars.IMAGE_MODEL,"disabled");
  assert.equal(config.vars.TTS_MODEL,"disabled");
  assert.equal(config.vars.ALEX_MEMORY,"separate");
  for(const key of ["ALEX_COMPANION","ALEX_COMPANION_AI","ALEX_SPEAKING"])assert.equal(config.vars[key],"off");
});

test("disabled memory keeps user words out of history and delivery checkpoints",async t=>{
  const {chat,storage,writes}=instance({ALEX_STYLE:"thoughtful"});
  await chat.alarm();
  const state=await storage.get("state");
  await chat.prepareProfile(state);
  const sent=[],calls=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    calls.push(JSON.parse(init.body));
    return Response.json({choices:[{message:{content:"Sounds fun!"}}]});
  });
  chat.send=async(_,text)=>{sent.push(text);return "sent"};
  await chat.deliverReply(state,{text:"I enjoy quiet orchards."},"one",{});
  await chat.deliverReply(state,{text:"How about you?"},"two",{});
  assert.deepEqual(sent,["Sounds fun!","Sounds fun!"]);
  assert.equal(calls.length,2);
  assert.match(calls[0].messages[0].content,/thoughtful/);
  assert.doesNotMatch(JSON.stringify(calls[1]),/quiet orchards/);
  assert.doesNotMatch(JSON.stringify(writes),/quiet orchards|How about you/);
  assert.deepEqual(state.history,[]);
  assert.deepEqual(state.notes,[]);
});

test("disabled provider capabilities cannot run via commands, natural requests or attachments",async t=>{
  const {chat,storage}=instance();
  const requests=t.mock.method(globalThis,"fetch",async()=>{throw Error("Unexpected network")});
  let downloads=0;
  chat.download=chat.downloadPDF=async()=>{downloads++};
  await chat.alarm();
  const state=await storage.get("state");
  await chat.prepareProfile(state);
  for(const text of ["/draw a kite","/say hello","/bubble hello","Draw a sunset","Read this aloud: Good morning!"]){
    assert.match((await chat.reply(state,text,{text})).text,/disabled/i,text);
  }
  for(const payload of [{image:{}},{quote:{image:{}}},{pdf:{}}]){
    assert.match((await chat.reply(state,"",{...payload,text:""})).text,/off/i);
  }
  assert.equal(requests.mock.callCount(),0);
  assert.equal(downloads,0);
  assert.match((await chat.reply(state,"/setting",{text:"/setting"})).text,/available/);
  await chat.reply(state,"/resume",{text:"/resume"});
  assert.equal(state.paused,false);
  await chat.save(state);
  await chat.alarm();
  assert.equal((await storage.get("state")).paused,false);
});

test("QQ needs explicit sharing and fresh QQ does not erase opted-in WeChat history",async()=>{
  const {chat,storage}=instance({PROFILE_ORIGIN:"https://example.org",ALEX_MEMORY:"shared",
    QQ_CONFIG:JSON.stringify({appId:"123456",appSecret:"fixture",owner:"other"})});
  await chat.alarm();
  const q=await chat.qq.load();
  assert.equal(q.memoryOff,true);
  assert.equal(q.speechMode,"manual");
  await storage.put(chat.qq.key,q);
  assert.match(await chat.profiles.issuePrivateCode(false,q),/isn't enabled/);
  const wx=await storage.get("state");
  wx.memoryOff=false;
  wx.history=[{role:"user",content:"I like apples.",at:1}];
  await storage.put("state",wx);
  await storage.put("profile",{binding:chat.profiles.binding,qqBinding:chat.profiles.qqBinding,fields:{nickname:"Example"},revision:"one"});
  await chat.qq.chat.prepareProfile(q);
  assert.equal(q.shared,true);
  assert.equal(q.memoryOff,false);
  await chat.qq.chat.save(q);
  const reopened=await storage.get("state");
  await chat.prepareProfile(reopened);
  assert.equal(reopened.history[0].content,"I like apples.");
});

test("target, migration and provider validation fail closed",()=>{
  const t={account:"a".repeat(32),name:"alex-"+"b".repeat(24),marker:"INSTALL_"+"C".repeat(24)};
  const s=["WX_TOKEN","WX_ORIGIN","BINDING_ID","OWNER","API_KEY","MODEL","API_BASE",t.marker];
  assert.equal(validateTarget(t,[{id:t.account}],s),t);
  assert.throws(()=>validateTarget(t,[],s));
  for(const k of s)assert.throws(()=>validateTarget(t,[{id:t.account}],s.filter(x=>x!==k)));
  assert.throws(()=>validateTarget({...t,name:"alex-local-template"},[{id:t.account}],s));
  for(const bad of [{shared:true},{API_KEY:"x"},{profileOrigin:"http://localhost"},{workersAI:"false"},{name:"someone"},{migrations:[]}])assert.throws(()=>makeConfig(bad));
  for(const bad of ["http://example.org","https://u:p@example.org","https://example.org/?key=abc","https://example.org/#token"])assert.throws(()=>modelEndpoint(bad));
  assert.equal(modelEndpoint("https://example.org/v1/chat/completions/"),"https://example.org/v1");
  const custom=makeConfig({profileOrigin:"https://example.org",shared:true,companion:true,workersAI:true});
  assert.deepEqual(custom.migrations,makeConfig().migrations);
  assert.deepEqual(custom.durable_objects,makeConfig().durable_objects);
  assert.equal(custom.ai.binding,"AI");
});

test("cloud owner extension validates the original platform and never weakens dual identity",async()=>{
  const {backupOwners,acceptsOwner}=await import("./backup-data.js");
  const chat={env:{OWNER:"wx-one"},profiles:{single:true},qq:{config:{appId:"12345"}}};
  const first=backupOwners(chat,{})[0],view={peer:{owner:"qq-one"}};
  const dual=backupOwners(chat,view)[0];
  assert.ok(acceptsOwner(chat,view,first));
  assert.ok(!acceptsOwner(chat,{},dual));
  assert.ok(!acceptsOwner(chat,{peer:{owner:"qq-two"}},dual));
  chat.env.OWNER="wx-two";
  assert.ok(!acceptsOwner(chat,view,first));
  assert.ok(!acceptsOwner(chat,view,dual));
});

test("custom bot name is used in closing cues and picture requests",async()=>{
  const {chatMoment,collectDelay}=await import("./dialogue.js");
  const {mediaCommand}=await import("./multimodal.js");
  for(const name of ["Sky","Robin"]){
    assert.equal(chatMoment("Good night, "+name+"!",name),"closing");
    assert.equal(collectDelay("Bye "+name,name),300);
    const result=await mediaCommand({ALEX_NAME:name},{},"Hey "+name+", send your avatar",async()=>{},null,async()=>({picture:true}));
    assert.ok(result?.media);
  }
});
