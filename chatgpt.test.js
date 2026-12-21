import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {SignJWT,generateKeyPair,exportJWK} from "jose";
import {start,styles,levels} from "./preview.js";

const issuer="https://auth.openai.com",base="https://api.openai.com/v1";
const scope="openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const pair=await generateKeyPair("RS256");
const jwk={...await exportJWK(pair.publicKey),kid:"test",alg:"RS256",use:"sig"};
const eventStream=events=>new Response(events.map(e=>"data: "+JSON.stringify(e)+"\r\n\r\n").join(""),{headers:{"content-type":"text/event-stream"}});
const completed=[{type:"response.output_text.delta",delta:"Hi there!"},{type:"response.completed",response:{status:"completed",usage:{input_tokens:4,output_tokens:2}}}];

async function fixture(t){
  const root=mkdtempSync(join(tmpdir(),"alex-signin-"));
  const original=globalThis.WebSocket;
  globalThis.WebSocket=class extends EventTarget{send(){}close(){}};
  t.after(()=>{globalThis.WebSocket=original});
  const local=globalThis.fetch,ctx={scope,sub:"example",events:completed,client:"oaiapp_fixture",refreshes:0,calls:[],exchanges:0};
  const app=await start(root);
  const {server,origin,authorize,runtime}=app;
  t.after(async()=>{
    await runtime.close();await runtime.plans.close();
    server.close();server.closeAllConnections();
    rmSync(root,{recursive:true,force:true});
  });
  const nonce=(await (await local(origin)).text()).match(/nonce="([a-f0-9]+)"/)[1];
  let admin="";
  const id=crypto.randomUUID(),choice={nickname:"Sky",style:styles[0][0],level:levels[0][0]};
  const post=async(route,data,extra={})=>{
    const r=await local(origin+"/"+route,{method:"POST",headers:{origin,"x-preview":nonce,"x-admin":admin,"content-type":"application/json",...extra},body:JSON.stringify({id,choice,...data})});
    const value=await r.json();
    assert.doesNotMatch(JSON.stringify(value),/private-access|private-refresh|eyJhbGci/);
    return value;
  };
  const act=(op,data={})=>post("chatgpt",{op,...data});
  const begin=async account=>{
    const {attempt,url}=await act("begin",{account});
    const target=new URL(url);
    assert.equal(target.origin+target.pathname,issuer+"/api/accounts/authorize");
    const q=ctx.query=target.searchParams;
    assert.equal(q.get("redirect_uri"),origin+"/auth/callback");
    assert.equal(q.get("scope"),scope);
    assert.equal(q.get("resource"),base);
    assert.equal(q.get("code_challenge_method"),"S256");
    assert(!q.has("client_secret"));
    return {attempt,q,callback:async(data={})=>{
      const params=new URLSearchParams({state:q.get("state"),code:"mock",...(account?{}:{client_id:ctx.client}),...data});
      const r=await local(origin+"/auth/callback?"+params,{redirect:"manual"});
      return r.headers.get("location");
    }};
  };
  assert.equal((await act("begin")).reason,"admin");
  admin=(await post("authorize",{ticket:authorize().split("#")[1]})).admin;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url===issuer+"/.well-known/jwks.json")return ctx.blocked?new Response(null,{status:403}):Response.json({keys:[jwk]});
    if(url===issuer+"/api/accounts/oauth/token"){
      const body=opts.body;
      assert.equal(body.get("client_id"),ctx.client);
      assert.equal(body.get("resource"),base);
      if(body.get("grant_type")==="refresh_token"){
        ctx.refreshes++;
        assert.equal(body.get("refresh_token"),"private-refresh-"+(ctx.refreshes-1));
        if(ctx.refreshError)return Response.json({error:ctx.refreshError},{status:400});
        return Response.json({token_type:"Bearer",access_token:"private-access-new",refresh_token:"private-refresh-"+ctx.refreshes,expires_in:3600});
      }
      ctx.exchanges++;
      assert.equal(createHash("sha256").update(body.get("code_verifier")).digest("base64url"),ctx.query.get("code_challenge"));
      assert.equal(body.get("redirect_uri"),ctx.query.get("redirect_uri"));
      const token=await new SignJWT({nonce:ctx.badNonce||ctx.query.get("nonce"),email:"user@example.invalid"})
        .setProtectedHeader({alg:"RS256",kid:"test"}).setIssuer(issuer).setAudience(ctx.aud||ctx.client)
        .setSubject(ctx.sub).setIssuedAt().setExpirationTime("5m").sign(pair.privateKey);
      return Response.json({scope:ctx.scope,token_type:"Bearer",access_token:"private-access",refresh_token:"private-refresh-0",expires_in:3600,id_token:token});
    }
    if(url===issuer+"/api/accounts/oauth/revoke"){
      ctx.revoked=opts.body.get("token");
      return new Response(null);
    }
    if(url===base+"/models")return Response.json({models:[{visibility:"hidden",slug:"internal"},
      {visibility:"list",display_name:"Friendly",slug:"sample"},{visibility:"list",display_name:"Also",slug:"abc"}]});
    if(url===base+"/responses"){
      assert.equal(opts.redirect,"error");
      assert.match(opts.headers.Authorization,/^Bearer private-access/);
      ctx.calls.push(JSON.parse(opts.body));
      return eventStream(ctx.events);
    }
    if(new URL(url).pathname.endsWith("/get_bot_qrcode"))return Response.json({qrcode:"fake",qrcode_img_content:"fake"});
    if(new URL(url).pathname.endsWith("/get_qrcode_status"))return Response.json({status:"confirmed",ilink_user_id:"fake",bot_token:"fake"});
    if(url.endsWith("/getupdates"))return Response.json({msgs:[]});
    if(new URL(url).hostname==="api.bot.qq.com"){
      if(url.endsWith("/app/getAppAccessToken"))return Response.json({access_token:"demo",expires_in:3000});
      if(url.endsWith("/gateway"))return Response.json({url:"wss://api.bot.qq.com/test"});
      if(url.endsWith("/messages"))return Response.json({id:"reply"});
    }
    throw Error("unexpected network");
  });
  async function login(){
    const {attempt,callback}=await begin();
    assert.equal(await callback(),"/auth/done");
    const {account}=await act("poll",{attempt});
    return account;
  }
  return {ctx,begin,login,act,runtime,post,root};
}

test("loopback validates state, consent, one-shot PKCE, nonce, audience and returning identity",async t=>{
  const {ctx,begin,login,act}=await fixture(t);
  ctx.blocked=true;
  assert.equal((await act("begin")).reason,"planBlocked");
  ctx.blocked=false;
  const first=await begin();
  assert.equal(first.q.get("client_id"),"dynamic_agent_client");
  assert.match(first.q.get("ext_agent_host_id"),/^urn:uuid:/);
  assert.equal(await first.callback({state:"wrong"}),"/auth/failed");
  assert.equal(await first.callback({error:"access_denied"}),"/auth/failed");
  assert.equal(await first.callback(),"/auth/failed");
  assert.equal(ctx.exchanges,0);
  for(const key of ["badNonce","aud"]){
    ctx[key]="bad";
    assert.equal(await (await begin()).callback(),"/auth/failed");
    delete ctx[key];
  }
  const account=await login();
  const returning=await begin(account);
  assert.equal(returning.q.get("client_id"),ctx.client);
  assert.equal(returning.q.get("ext_agent_host_id"),first.q.get("ext_agent_host_id"));
  assert.equal(await returning.callback({client_id:"other"}),"/auth/failed");
  ctx.sub="different";
  assert.equal(await (await begin(account)).callback(),"/auth/failed");
  assert.equal((await act("accounts")).users.length,1);
  assert.equal((await act("accounts")).users[0].enabled,true);
});

test("identity alone cannot use plan, reauthorization reuses client, temporary tokens stay in memory",async t=>{
  const {ctx,login,begin,act,root}=await fixture(t);
  ctx.scope="openid email";
  const account=await login();
  assert.equal((await act("models",{account})).reason,"planScope");
  const retry=await begin(account);
  assert.equal(retry.q.get("prompt"),"consent");
  ctx.scope=scope;
  assert.equal(await retry.callback(),"/auth/done");
  assert.equal((await act("accounts")).users[0].enabled,true);
  assert.doesNotMatch(readFileSync(join(root,".alex-local/chatgpt/private.sqlite"),"utf8"),/private-access|private-refresh|user@example/);
  ctx.client="oaiapp_second";const another=await login();
  assert.notEqual(another,account);
  await act("logout",{account});
  assert.equal(ctx.revoked,"private-refresh-0");
  assert.deepEqual((await act("accounts")).users.map(u=>u.signed),[false,true]);
});

test("ChatGPT models, probe, trial and WeChat use complete Responses, block cloud and pause on limit",async t=>{
  const {ctx,login,act,post,runtime}=await fixture(t);
  const account=await login(),credentials={kind:"chatgpt",account,model:"sample"};
  assert.deepEqual((await act("models",{account})).models.map(m=>m.slug),["sample","abc"]);
  assert.equal((await post("probe",{consent:true,credentials:{...credentials,model:"internal"}})).reason,"planModel");
  assert.equal((await post("control",{op:"cloudQR",credentials})).reason,"planCloud");
  const report=await post("control",{op:"diagnose",scope:"draft",credentials,extras:{speechModel:"ignored",imageModel:"ignored"}});
  assert.deepEqual(report.rows.filter(r=>r.mode==="test").map(r=>r.key),["chat","vision"]);
  assert.equal(ctx.calls.length,0);
  assert.ok((await post("probe",{consent:true,credentials})).elapsedMs);
  const body=ctx.calls[0];
  assert.equal(body.store,false);assert.equal(body.stream,true);assert.equal(body.model,"sample");
  assert.equal(body.input[0].role,"developer");assert.equal(body.input.at(-1).content,"Hi");
  assert.equal(body.max_output_tokens,undefined);
  assert.equal((await post("connect",{credentials})).greeting,"Hi there!");
  assert.ok((await post("message",{text:"How are you?"})).replies.length);
  const {job}=await post("control",{op:"wx",credentials,persist:true});
  const status=await post("control",{op:"poll",job});
  assert.equal(status.plan,account,JSON.stringify(status));
  const qq=await post("control",{op:"qq",join:true,appId:"12345",secret:"test-secret"});
  assert.ok(qq.pair);
  await runtime.chat.qq.handle({id:crypto.randomUUID(),author:{user_openid:"fixture"},content:"/pair "+qq.pair});
  const chat=runtime.chat.qq.chat,state=await runtime.chat.qq.load();
  chat.send=async()=>crypto.randomUUID();
  await chat.processMessage(state,{text:"Do you like apples?"},crypto.randomUUID(),{},await chat.prepareProfile(state));
  assert.match(JSON.stringify(ctx.calls.at(-1).input),/like apples/);
  assert.equal(chat.env.API_KEY,undefined);
  assert.match((await chat.reply(state,"/voice on",{})).text,/transcripts only/);
  assert.ok(state.voiceOff);
  assert.match((await chat.reply(state,"/voice auto",{})).text,/disabled/);
  assert.equal(chat.env.features.pdf,"");
  const service={model:"voice-api",key:"sample-secret",base:"https://service.invalid/v1",consent:true};
  const updated=await post("control",{op:"update",extras:{speaking:true},services:{audio:service,speech:service}});
  assert.ok(updated.features.audio&&updated.features.speech);
  const live=await post("control",{op:"diagnose",scope:"live"});
  assert.equal(live.rows.find(r=>r.key==="speech").host,"service.invalid");
  assert.doesNotMatch(JSON.stringify(live),/sample-secret|private-access/);
  assert.doesNotMatch(JSON.stringify(updated),/sample-secret/);
  assert.equal(runtime.chat.qq.chat.env.ALEX_SPEAKING,"on");
  assert.match((await runtime.chat.qq.chat.reply(state,"/voice on",{})).text,/audio on/);
  await runtime.close();await runtime.plans.close();
  assert.equal((await post("control",{op:"resume"})).planState.enabled,true);
  await act("models",{account});
  ctx.events=completed.slice(0,1);
  const probe=()=>post("probe",{consent:true,credentials});
  assert.equal((await probe()).reason,"planReply");
  ctx.events.push({type:"response.failed",response:{error:{code:"subscription_sharing_usage_limit_exceeded"}}});
  assert.equal((await probe()).reason,"planLimit");
  const n=ctx.calls.length;
  assert.equal((await probe()).reason,"planLimit");assert.equal(ctx.calls.length,n);
  await act("retry",{account});
  ctx.events=completed;
  assert.ok((await probe()).elapsedMs);
});

test("concurrent requests serialize rotating refresh and terminal refresh errors stop requests",async t=>{
  const {ctx,login,act,runtime}=await fixture(t);
  const account=await login(),u=runtime.plans.user(account);
  u.session.expires=0;
  await Promise.all([act("models",{account}),act("models",{account})]);
  assert.equal(ctx.refreshes,1);
  assert.equal(u.session.refresh,"private-refresh-1");
  u.session.expires=0;ctx.refreshError="invalid_grant";
  assert.equal((await act("models",{account})).reason,"planExpired");
  assert.equal((await act("accounts")).users[0].signed,false);
});