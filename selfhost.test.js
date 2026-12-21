import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync,mkdirSync,writeFileSync,chmodSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {prepare,serve,openStore} from "./selfhost.js";
import {main} from "./installer.js";

function example(t,answer=""){
  const root=mkdtempSync(join(tmpdir(),"alex-host-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return {root,options:{
    prompt:async()=>answer,
    provider:async()=>({API_BASE:"https://model.invalid/v1",API_KEY:"fixture",MODEL:"test"}),
    bind:async()=>({WX_TOKEN:"fake",WX_ORIGIN:"https://ilinkai.weixin.qq.com",OWNER:"owner",BINDING_ID:"binding"})
  }};
}
function incoming(id,text,from="owner"){
  return {message_id:id,from_user_id:from,message_type:1,context_token:"test",item_list:[{type:1,text_item:{text}}]};
}
test("standalone wizard uses only the selected service and WeChat, never Wrangler",async t=>{
  const {root}=example(t);
  const answers=["","https://model.invalid/v1","YES","fixture","test"];
  const logs=t.mock.method(console,"log",()=>{});
  const requests=t.mock.method(globalThis,"fetch",async(url,init)=>{
    const u=new URL(url);
    if(u.hostname==="model.invalid"){
      assert.equal(init.headers.Authorization,"Bearer fixture");
      if(u.pathname==="/v1/models")return Response.json({data:[{id:"test"}]});
      assert.equal(u.pathname,"/v1/chat/completions");
      assert.equal(JSON.parse(init.body).messages.at(-1).content,"Hi");
      return Response.json({choices:[{message:{content:"Hello!"}}]});
    }
    assert.equal(u.hostname,"ilinkai.weixin.qq.com");
    if(u.pathname.endsWith("/get_bot_qrcode"))return Response.json({qrcode:"test",qrcode_img_content:"test"});
    assert.ok(u.pathname.endsWith("/get_qrcode_status"));
    return Response.json({status:"confirmed",ilink_user_id:"owner",bot_token:"fake-token"});
  });
  const session=await prepare(root,{prompt:async(_,secret)=>{if(answers.length===2)assert.ok(secret);return answers.shift()}});
  try{
    assert.equal(session.chat.env.OWNER,"owner");
    assert.equal(requests.mock.callCount(),4);
    assert.equal(answers.length,0);
    assert.doesNotMatch(JSON.stringify(logs.mock.calls.map(c=>c.arguments)),/fixture|fake-token/);
    assert.deepEqual(readdirSync(root),[]);
  }finally{session.storage.close()}
});
test("temporary Node host performs owner-only WeChat polling, real chat routing and orderly stop without files",async t=>{
  const {root,options}=example(t);
  const session=await prepare(root,options);
  const stop=new AbortController();
  const sent=[],calls=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url==="https://model.invalid/v1/chat/completions"){
      calls.push(body.messages.at(-1).content);
      assert.equal(init.headers.Authorization,"Bearer fixture");
      return Response.json({choices:[{message:{content:"That's great!"}}]});
    }
    assert.equal(new URL(url).hostname,"ilinkai.weixin.qq.com");
    assert.equal(init.headers.Authorization,"Bearer fake");
    if(url.endsWith("/getupdates")){
      stop.abort();
      return Response.json({msgs:[incoming("1","other","guest"),{...incoming("2","group"),group_id:"group"},
        incoming("3","/status"),incoming("4","/vision on"),incoming("5","I tried skating today.")]});
    }
    assert.ok(url.endsWith("/sendmessage"));
    assert.equal(body.msg.to_user_id,"owner");
    sent.push(body.msg.item_list[0].text_item.text);
    return Response.json({message_id:sent.length});
  });
  await serve(session,stop.signal);
  assert.match(sent[0],/Memory: off/);
  assert.match(sent[1],/WeChat text mode/);
  assert.equal(sent[2],"That's great!");
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes("skating"));
  assert.deepEqual(readdirSync(root),[]);
});

test("persistent opt-in saves only locally, excludes simultaneous readers and reuses the cursor after restart",async t=>{
  const {root,options}=example(t,"SAVE");
  mkdirSync(join(root,".alex-local"));
  writeFileSync(join(root,".alex-local","settings.json"),'{"nickname":"Nova"}');
  const first=await prepare(root,options);
  try{
    assert.equal(first.chat.env.ALEX_NAME,"Nova");
    await assert.rejects(prepare(root,{resume:true}));
    t.mock.method(globalThis,"fetch",async()=>Response.json({msgs:[],get_updates_buf:"cursor-42"}));
    await first.chat.alarm();
    assert.ok(first.storage.next>Date.now());
  }finally{first.storage.close()}
  const second=await prepare(root,{resume:true});
  try{
    assert.equal(second.chat.env.WX_TOKEN,"fake");
    assert.equal((await second.storage.get("state")).cursor,"cursor-42");
    assert.equal(second.chat.env.API_KEY,"fixture");
    assert.equal(second.chat.env.PROFILE_ORIGIN,"");
    assert.equal(second.chat.qq,undefined);
  }finally{second.storage.close()}
  const cwd=process.cwd();
  try{process.chdir(root);await assert.rejects(main("install"),/separate directory/)}finally{process.chdir(cwd)}
  if(process.platform!=="win32"){
    chmodSync(join(root,".alex-local","wechat","private.sqlite"),0o644);
    await assert.rejects(prepare(root,{resume:true}),/permissions/);
  }
});
test("resume and cancellation never trigger implicit pairing or overwrite another installation",async t=>{
  const {root,options}=example(t,"no");
  await assert.rejects(prepare(root,{resume:true}));
  assert.equal(await prepare(root,options),undefined);
  assert.deepEqual(readdirSync(root),[]);
  mkdirSync(join(root,".alex-local"));
  writeFileSync(join(root,".alex-local","target.json"),"{}");
  await assert.rejects(prepare(root,options),/separate/);
});
test("restart after a failed install still needs consent and rollback discards partial updates",async t=>{
  const {root,options}=example(t,"SAVE");
  await assert.rejects(prepare(root,{...options,bind:async()=>{throw Error("aborted")}}));
  await assert.rejects(prepare(root,{resume:true}));
  const temporary=await prepare(root,{...options,prompt:async()=>""});
  assert.equal(temporary.persist,false);
  temporary.storage.close();
  await assert.rejects(prepare(root,{resume:true}));
  const {storage}=await prepare(root,options);
  try{
    await assert.rejects(storage.transaction(async tx=>{await tx.put("test",true);throw Error("cancel")}));
    assert.equal(await storage.get("test"),undefined);
  }finally{storage.close()}
});
test("transient stores are isolated",async()=>{
  const a=openStore(),b=openStore();
  try{await a.put("k",1);assert.equal(await b.get("k"),undefined)}
  finally{a.close();b.close()}
});

function mockQQ(t){
  const messages=[],modelCalls=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const u=new URL(url);
    if(u.hostname==="model.invalid"){
      modelCalls.push(JSON.parse(init.body).messages);
      return Response.json({choices:[{message:{content:"Sounds good!"}}]});
    }
    assert.equal(u.hostname,"api.bot.qq.com");
    if(u.pathname==="/app/getAppAccessToken")return Response.json({access_token:"test-token",expires_in:3000});
    assert.equal(init.headers.Authorization,"QQBot test-token");
    if(u.pathname==="/gateway")return Response.json({url:"wss://api.bot.qq.com/test"});
    assert.equal(u.pathname,"/v2/users/owner_account/messages");
    messages.push(JSON.parse(init.body).content);
    return Response.json({id:String(messages.length)});
  });
  return {messages,modelCalls};
}
function qqOptions(options,save="",owner="owner_account"){
  const answers=[save,"12345","fake-secret",owner];
  return {...options,qq:true,bind:async()=>{throw Error("Unexpected WeChat binding")},
    prompt:async(_,hidden)=>{if(answers.length<=2)assert.equal(hidden,true);return answers.shift()}};
}
const qqMsg=(id,content,user_openid="owner_account")=>({id,content,author:{user_openid}});

test("QQ runs without WeChat, dispatches only owner events through the gateway, and stops cleanly",async t=>{
  const {root,options}=example(t);
  const {messages,modelCalls}=mockQQ(t);
  const original=globalThis.WebSocket;
  let closed=false,identify;
  const ready=Promise.withResolvers();
  globalThis.WebSocket=class extends EventTarget{
    constructor(url){
      super();
      assert.equal(url,"wss://api.bot.qq.com/test");
      queueMicrotask(()=>{
        this.packet({op:10,d:{heartbeat_interval:30000}});
        this.packet({op:0,s:1,t:"READY",d:{session_id:"fixture"}});
        ready.resolve(this);
      });
    }
    packet(data){this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(data)}))}
    send(packet){identify=JSON.parse(packet)}
    close(){closed=true}
  };
  t.after(()=>{globalThis.WebSocket=original});
  const session=await prepare(root,qqOptions(options));
  assert.equal(session.chat.env.WX_TOKEN,undefined);
  assert.equal(session.chat.qq.chat.env.ALEX_HOST,"node");
  const controller=new AbortController();
  const run=serve(session,controller.signal);
  try{
    const socket=await ready.promise;
    assert.equal(identify.op,2);
    assert.equal(identify.d.token,"QQBot test-token");
    const send=d=>socket.packet({op:0,t:"C2C_MESSAGE_CREATE",d});
    send(qqMsg("a","/status","other"));
    send({...qqMsg("b","/status"),group_openid:"room"});
    send(qqMsg("c","/status"));
    send(qqMsg("d","/vision on"));
    send(qqMsg("e","My train arrived today."));
    await session.chat.qq.serial;
    assert.equal(messages.length,3);
    assert.match(messages[0],/Memory: off/);
    assert.match(messages[1],/QQ text mode/);
    assert.equal(messages[2],"Sounds good!");
    assert.equal(modelCalls.length,1);
    assert.equal(await session.storage.get("state"),undefined);
    assert.deepEqual(readdirSync(root),[]);
  }finally{controller.abort();await run}
  assert.equal(closed,true);
  assert.equal(session.chat.qq.reconnect,undefined);
});
test("QQ pairing is private, expires, rotates on interactive restart and persists independently of WeChat",async t=>{
  const {root,options}=example(t);
  const {messages}=mockQQ(t);
  t.mock.method(console,"log",()=>{});
  const wx=await prepare(root,{...options,prompt:async()=>"SAVE"});
  try{
  const first=await prepare(root,qqOptions(options,"SAVE",""));
  const old=first.chat.qq.config.pairCode;
  try{
    first.chat.qq.config.expires=0;
    await first.chat.qq.handle(qqMsg("0","/pair "+old));
    assert.equal(messages.length,0);
  }finally{first.storage.close()}
  await assert.rejects(prepare(root,{qq:true,resume:true}),/pairing required/);
  const next=await prepare(root,{qq:true});
  try{
    const qq=next.chat.qq;
    assert.notEqual(qq.config.pairCode,old);
    await qq.handle(qqMsg("1","/pair "+old));
    await qq.handle({...qqMsg("2","/pair "+qq.config.pairCode),group_openid:"room"});
    assert.equal(messages.length,0);
    await qq.handle(qqMsg("3","/pair "+qq.config.pairCode));
    await qq.handle(qqMsg("4","/pair "+qq.config.pairCode,"intruder"));
    assert.equal(messages.length,1);
    assert.equal((await qq.load()).owner,"owner_account");
    assert.equal(await wx.storage.get(qq.key),undefined);
  }finally{next.storage.close()}
  const restored=await prepare(root,{qq:true,resume:true});
  try{
    await restored.chat.qq.handle(qqMsg("5","/status","intruder"));
    await restored.chat.qq.handle(qqMsg("6","/status"));
    assert.equal(messages.length,2);
    assert.match(messages.at(-1),/Memory: off/);
  }finally{restored.storage.close()}
  }finally{wx.storage.close()}
});
