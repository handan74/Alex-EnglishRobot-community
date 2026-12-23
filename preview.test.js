import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,rm,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {stickers} from "./assets/stickers.js";
import {start,styles,levels} from "./preview.js";
import {EventEmitter} from "node:events";
import {localTunnel,sshArgs} from "./tunnel.js";

async function fixture(t,options){
  const dir=await mkdtemp(join(tmpdir(),"alex-client-"));
  const {server,origin,authorize,confirm}=await start(dir,options);
  t.after(async()=>{server.close();server.closeAllConnections();await rm(dir,{recursive:true,force:true})});
  const local=globalThis.fetch;
  const html=await (await local(origin)).text();
  const nonce=html.match(/nonce="([a-f0-9]+)"/)[1];
  assert.doesNotMatch(html,/@@[a-z]+@@/);
  const id=crypto.randomUUID();
  const choice={nickname:"Nova",style:styles[1][0],level:levels[2][0]};
  const credentials={base:"https://model.invalid/v1/",key:"test-only-value",model:"demo"};
  let admin="";
  const post=(path,data={},headers={})=>local(origin+"/"+path,{method:"POST",headers:{"content-type":"application/json","x-preview":nonce,"x-admin":admin,origin,...headers},body:JSON.stringify({id,choice,...data})});
  const ticket=authorize().split("#")[1];
  assert.equal((await post("init")).status,403);
  admin=(await (await post("authorize",{ticket})).json()).admin;
  assert.equal((await post("authorize",{ticket})).status,403);
  return {dir,choice,credentials,post,html,server,confirm,origin};
}

test("one copy action per command group preserves the server commands on separate lines",async t=>{
  const {html}=await fixture(t);
  const host=html.split('<div id="host" hidden>')[1].split('<div id="cloud" hidden>')[0];
  assert.doesNotMatch(host,/复制两行|ssh -N|\/status|\/pair|在本机浏览器/);
  assert.match(host,/id="sshHost"/);
  assert.doesNotMatch(host,/type="password"/);
  assert.match(html,/id="hostNext"/);
  assert.match(html,/code\.after\(copyAction\(code,code\.dataset\.copy\)\)/);
  const commands=[...html.matchAll(/<code data-copy="[^"]+">([^<]+)<\/code>/g)].map(m=>m[1].replaceAll("\r\n","\n"));
  assert.deepEqual(commands,["npm ci --omit=dev\nnpm run server","npm run resume","/qqpair","/status","/status"]);
  assert.match(html,/commandCopy\("\/pair "\+code,/);
  assert.match(html,/commandCopy\(cloudTarget,/);
  assert.doesNotMatch(html,/navigator\.clipboard\.read/);
});

test("settings connection accepts only a pinned HTTPS origin and fixed API paths",async()=>{
  const {cloudApi,safeOrigin}=await import("./private.js");
  for(const origin of ["https://127.0.0.1","http://example.org","https://user@example.org","https://example.org/","https://localhost","https://example.org:8080","https://[::1]"]){
    assert.equal(safeOrigin(origin),false);
    assert.throws(()=>cloudApi(origin,"/api/manage","{}"));
  }
  const origin="https://test.invalid";
  assert.ok(safeOrigin(origin));
  for(const path of ["//elsewhere.invalid","/api/admin","/api/login?next=x","/api/login/../manage"])
    assert.throws(()=>cloudApi(origin,path,"{}"));
  assert.throws(()=>cloudApi(origin,"/api/manage","x".repeat(8193)));
});

const login={op:"start",host:"example.org",user:"ubuntu",port:22,channel:"qq"};
test("only the authenticated local wizard can launch a fixed loopback forward",async t=>{
  let runs=0;
  const sshOptions={available:async()=>true,launch:()=>{runs++;throw Object.assign(Error("missing"),{code:"ENOENT"})}};
  const local=await fixture(t,{sshOptions});
  const remote=await fixture(t,{remote:true,sshOptions});
  assert.equal((await local.post("ssh",login,{"x-admin":""})).status,403);
  assert.equal((await remote.post("ssh",login)).status,403);
  assert.equal((await local.post("ssh",login,{origin:"https://example.org"})).status,403);
  for(const bad of [{host:"-x"},{host:"a b"},{host:"test\n"},{host:"a:22"},{host:"https://host"},{host:"x&run"},
    {user:"name@host"},{user:"-o"},{port:65536},{port:0},{port:"22"},{channel:"abc"}]){
    assert.equal((await (await local.post("ssh",{...login,...bad})).json()).reason,"sshInput");
  }
  assert.equal(runs,0);
  assert.equal((await (await local.post("ssh",login)).json()).reason,"sshMissing");
  assert.equal(runs,1);
  const args=sshArgs({...login,host:"2001:db8::1",port:2222},false);
  assert.ok(args.includes("StrictHostKeyChecking=yes")&&args.includes("BatchMode=yes"));
  assert.deepEqual(args.slice(-5),["-p","2222","-l","ubuntu","2001:db8::1"]);
});

test("SSH waits for tunnel readiness, never replaces a busy port and stops its own child",async t=>{
  let busy=true,attempts=0,released=false,killed=0;
  const service=localTunnel({available:async()=>!busy,takeTerminal:()=>()=>{released=true},
    launch:(file,args,options)=>{
      assert.match(file,/[/\\]ssh(?:\.exe)?$/);
      assert.equal(options.shell,false);
      assert.equal(options.stdio,"inherit");
      assert.deepEqual(args.slice(0,4),["-F","none","-N","-T"]);
      assert.ok(args.includes("StrictHostKeyChecking=ask"));
      assert.ok(args.includes("127.0.0.1:47821:127.0.0.1:47821"));
      const child=new EventEmitter();
      child.kill=()=>{killed++;child.emit("exit")};
      return child;
    },
    probe:async data=>{
      assert.deepEqual(data,{op:"begin",channel:"qq"});
      return attempts++?{id:"test",code:"123456"}:{reason:"noTunnel"};
    }});
  t.after(service.stop);
  assert.equal((await service.action(login)).reason,"sshBusy");
  busy=false;
  const {id}=await service.action(login);
  assert.ok(id);
  assert.equal((await service.action(login)).reason,"sshBusy");
  assert.equal((await service.action({op:"check",id})).pending,true);
  assert.equal((await service.action({op:"check",id})).code,"123456");
  assert.equal((await service.action({op:"stop",id:"other"})).reason,"sshFailed");
  assert.equal(killed,0);
  await service.action({op:"stop",id});
  assert.equal(killed,1);
  assert.ok(released);
});

test("the server terminal alone approves a one-use, platform-specific handoff",async t=>{
  let now=Date.now();
  t.mock.method(Date,"now",()=>now);
  const requests=[];
  const remote=await fixture(t,{remote:true,terminal:platform=>requests.push(platform)});
  const local=await fixture(t,{tunnelPort:remote.server.address().port});
  const begin=channel=>local.post("tunnel",{op:"begin",channel}).then(r=>r.json());
  const poll=id=>local.post("tunnel",{op:"poll",id}).then(r=>r.json());
  const auth=async ticket=>fetch(remote.origin+"/authorize",{method:"POST",headers:{
    origin:remote.origin,"x-preview":remote.html.match(/nonce="([a-f0-9]+)"/)[1],
    "content-type":"application/json"},body:JSON.stringify({ticket})});
  assert.equal((await local.post("tunnel",{op:"begin",channel:"qq"},{"x-admin":""})).status,403);
  assert.equal((await remote.post("terminal-pair",{op:"begin",channel:"qq"},{"x-alex-tunnel":"1"})).status,403);
  assert.equal((await remote.post("tunnel",{op:"begin",channel:"qq"})).status,403);
  assert.equal((await begin("other")).reason,"linkExpired");
  const first=await begin("qq");
  assert.deepEqual(requests,["qq"]);
  assert.match(first.code,/^\d{6}$/);
  assert.equal((await auth(first.code)).status,403);
  assert.equal(remote.confirm("000000"),false);
  assert.deepEqual(await poll(first.id),{pending:true});
  assert.equal(remote.confirm(first.code),true);
  assert.equal(remote.confirm(first.code),false);
  const {ticket}=await poll(first.id);
  assert.deepEqual(await poll(first.id),{reason:"linkExpired"});
  assert.equal((await (await auth(ticket)).json()).pairedChannel,"qq");
  assert.equal((await auth(ticket)).status,403);
  assert.equal((await remote.post("init")).status,403);
  const second=await begin("wechat");
  await local.post("tunnel",{op:"cancel",id:second.id});
  assert.equal(remote.confirm(second.code),false);
  const expired=await begin("wechat");
  now+=120001;
  assert.equal(remote.confirm(expired.code),false);
  assert.deepEqual(await poll(expired.id),{reason:"linkExpired"});
  const last=await begin("wechat");
  assert.ok(remote.confirm(last.code));
  const ready=await poll(last.id);
  now+=30001;
  assert.equal((await auth(ready.ticket)).status,403);
  const update=await begin("update");
  assert.ok(remote.confirm(update.code));
  const granted=await poll(update.id);
  assert.equal((await (await auth(granted.ticket)).json()).pairedChannel,"update");
  assert.equal((await auth(granted.ticket)).status,403);
  const manage=await begin("manage");
  assert.ok(remote.confirm(manage.code));
  const access=await poll(manage.id);
  assert.equal((await (await auth(access.ticket)).json()).pairedChannel,"manage");
  assert.equal((await auth(access.ticket)).status,403);
});

test("tunnel errors stay in the wizard when there is no interactive server",async t=>{
  const remote=await fixture(t,{remote:true});
  const local=await fixture(t,{tunnelPort:remote.server.address().port});
  const begin=()=>local.post("tunnel",{op:"begin",channel:"wechat"}).then(r=>r.json());
  assert.deepEqual(await begin(),{reason:"noTerminal"});
  remote.server.close();
  remote.server.closeAllConnections();
  assert.deepEqual(await begin(),{reason:"noTunnel"});
});

test("platform buttons embed the original Tencent icons without external requests",async t=>{
  const {html}=await fixture(t);
  for(const [id,sha] of Object.entries({
    wechat:"058bf1b3661dac713bb1807fbadbe1e6c2b1f5513d93ecae61c986ebb76b1edf",
    qq:"ee3ab39d757df98d57d676779b97fb8e20d70c97900976b4ffe239f3b6a54bfe"
  })){
    const button=html.split('<button id="'+id+'"')[1].split('</button>')[0];
    const png=button.match(/<img alt="" src="data:image\/png;base64,([^"]+)"/);
    assert.ok(png,id);
    assert.equal(createHash("sha256").update(Buffer.from(png[1],"base64")).digest("hex"),sha);
  }
});

test("ChatGPT limits are visible before authorization without waiting for account discovery",async t=>{
  const {html}=await fixture(t);
  const template=html.split('<template id="planTemplate">')[1].split('</template>')[0];
  const body=template.split('<div class="planBody" hidden>')[1];
  const limits=body.match(/^\s*<div class="planLimits" role="note">([\s\S]+?)<\/div>/)?.[1];
  assert.ok(limits&&body.indexOf(limits)<body.indexOf('class="beginLogin"'));
  assert.match(limits,/OpenAI 官方限制/);
  assert.ok(limits.includes('href="https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations"'));
  assert.deepEqual([...limits.matchAll(/<li><b>(.*?)<\/b>/g)].map(m=>m[1]),["原声理解","语音合成","视频理解","AI 生图"]);
  assert.match(limits,/转写.*发音/);
  assert.match(limits,/<\/ul>\s*<small>.*API Key.*计费/);
});

test("real client routes model discovery and conversation through the selected provider, local commands stay local",async t=>{
  const {post,credentials,choice}=await fixture(t);
  const calls=[];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(init.headers.Authorization,"Bearer "+credentials.key);
    calls.push(url);
    if(url==="https://model.invalid/v1/models")return Response.json({data:[{id:"demo"}]});
    assert.equal(url,"https://model.invalid/v1/chat/completions");
    const {messages,model}=JSON.parse(init.body);
    assert.equal(model,"demo");
    assert.equal(messages.length,2);
    assert.match(messages[0].content,/You're Nova,/);
    assert.ok(messages[0].content.includes(choice.style));
    assert.ok(messages[0].content.includes(calls.length===2?choice.level:levels[1][0]));
    return Response.json({choices:[{message:{content:messages.at(-1).content==="Hi"?"Nice to meet you!":"Your second reply."}}]});
  });
  assert.deepEqual(await (await post("models",{credentials})).json(),{names:["demo"]});
  assert.deepEqual(await (await post("connect",{credentials})).json(),{greeting:"Nice to meet you!"});
  const turn=async(text)=> (await post("message",{text,choice:{...choice,level:levels[1][0]}})).json();
  assert.equal((await turn("How are you?")).replies[0].text,"Your second reply.");
  assert.match((await turn("/status")).replies[0].text,/Memory: off/);
  assert.match((await turn("/help")).replies[0].text,/trial chat/);
  assert.match((await turn("Remind me tomorrow at 08:00 to read")).replies[0].text,/connected private chat/);
  assert.equal((await turn("/resume")).paused,false);
  assert.equal((await turn("/pause")).paused,true);
  assert.match((await turn("/card yay Good luck!")).replies[0].image,/^data:image\/png;base64,/);
  assert.equal(calls.length,3);
  assert.equal((await post("message",{id:crypto.randomUUID(),text:"test"})).status,410);
  await post("reset");
  assert.equal((await post("message",{text:"test"})).status,410);
});

test("home checks use only the selected trial model and expire on disconnect",async t=>{
  const {post,credentials}=await fixture(t);
  const calls=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[{message:{content:"Hello!"}}]}));
  const check={op:"diagnose",scope:"home",tryMain:true};
  const draft=await (await post("control",{...check,credentials})).json();
  assert.equal(draft.first,false);
  assert.equal(draft.rows.length,6);
  assert.equal(calls.mock.callCount(),0);
  assert.equal((await post("connect",{credentials})).status,200);
  const {ticket,...info}=await (await post("control",{...check,trial:true})).json();
  assert.equal(calls.mock.callCount(),1);
  assert.equal(info.first,false);
  assert.deepEqual(info.candidates,["speech","image","pdf"]);
  assert.doesNotMatch(JSON.stringify(info),/test-only-value/);
  const run={op:"probeFeature",ticket,key:"chat",consent:true};
  assert.equal((await (await post("control",run)).json()).mode,"passed");
  await post("reset");
  assert.equal((await post("control",run)).status,400);
  assert.equal((await post("control",{...check,trial:true})).status,400);
  assert.equal(calls.mock.callCount(),2);
});

test("save stores only public choices, reloads them and refuses an installed target",async t=>{
  const {post,dir,choice,credentials}=await fixture(t);
  assert.equal((await post("save",{credentials})).status,200);
  const path=join(dir,".alex-local","settings.json");
  assert.deepEqual(JSON.parse(await readFile(path,"utf8")),choice);
  assert.deepEqual((await (await post("init")).json()).saved,choice);
  assert.equal((await post("save",{choice:{...choice,API_KEY:"test"}})).status,409);
  await writeFile(join(dir,".alex-local","target.json"),"{}");
  assert.equal((await post("save",{choice:{...choice,nickname:"Mia"}})).status,409);
  assert.deepEqual(JSON.parse(await readFile(path,"utf8")),choice);
});

test("management names require authorization, persist independently, and never change deployment or persona",async t=>{
  const {post,dir,choice}=await fixture(t);
  await post("save");
  const target=join(dir,".alex-local","target.json");
  const ref=JSON.stringify({name:"alex-example",linked:true});
  await writeFile(target,ref);
  const edit={op:"rename",from:"main",to:"main",label:"口语练习"};
  assert.equal((await post("bots",edit,{"x-admin":"wrong"})).status,403);
  for(const bad of [{from:"other"},{to:".."},{to:"0".repeat(32)},{label:" "},{label:42},{label:"x".repeat(33)},{label:"a\nb"},{label:"a\u202eb"}]){
    assert.equal((await post("bots",{...edit,...bad})).status,400);
  }
  assert.equal((await post("bots",edit)).status,200);
  assert.equal((await (await post("init")).json()).botLabel,edit.label);
  assert.equal(await readFile(join(dir,".alex-local","management-name.json"),"utf8"),JSON.stringify(edit.label));
  assert.equal(await readFile(target,"utf8"),ref);
  assert.deepEqual(JSON.parse(await readFile(join(dir,".alex-local","settings.json"),"utf8")),choice);
  assert.equal((await post("bots",{...edit,label:""})).status,200);
  assert.equal((await (await post("init")).json()).botLabel,"");
});

test("a linked Worker keeps its locked configuration when adding a new robot",async t=>{
  const {post,dir,choice}=await fixture(t);
  await post("save");
  const target=join(dir,".alex-local","target.json");
  const ref=JSON.stringify({name:"alex-original",linked:true});
  await writeFile(target,ref);
  const {admin}=await (await post("bots",{op:"create",from:"main"})).json();
  assert.ok(admin);
  assert.equal((await post("init")).status,403);
  const next=(path,data)=>post(path,data,{"x-admin":admin});
  const {bot,locked,multiple}=await (await next("init")).json();
  assert.ok(!locked&&multiple&&bot!=="main");
  assert.equal((await next("save",{choice:{...choice,nickname:"Sunny"}})).status,200);
  assert.equal((await (await next("init")).json()).saved.nickname,"Sunny");
  assert.equal(await readFile(target,"utf8"),ref);
  assert.deepEqual(JSON.parse(await readFile(join(dir,".alex-local","settings.json"),"utf8")),choice);
  const {admin:back}=await (await next("bots",{op:"select",from:bot,to:"main"})).json();
  assert.equal((await next("init")).status,403);
  assert.equal((await (await post("init",{},{"x-admin":back})).json()).locked,true);
});

test("rejects foreign origins and invalid endpoints, redacts upstream failures",async t=>{
  const {post,credentials}=await fixture(t);
  const mock=t.mock.method(globalThis,"fetch",async()=>new Response("test-only-value",{status:401}));
  assert.equal((await post("connect",{credentials},{origin:"https://example.invalid"})).status,403);
  assert.equal((await post("connect",{credentials},{"x-preview":"wrong"})).status,403);
  assert.equal((await post("connect",{credentials:{...credentials,base:"http://example.invalid"}})).status,400);
  assert.equal(mock.mock.callCount(),0);
  const failure=await post("connect",{credentials});
  assert.equal(failure.status,400);
  assert.deepEqual(await failure.json(),{status:"401"});
});

test("deployment tool installation requires the local management session and original package",async t=>{
  const {post}=await fixture(t);
  const request={op:"cloudInstall",args:["untrusted"],path:"ignored"};
  assert.equal((await post("control",request,{"x-admin":""})).status,403);
  assert.equal((await post("control",request,{origin:"https://example.invalid"})).status,403);
  assert.deepEqual(await (await post("control",request)).json(),{reason:"toolPackage"});
});

test("probe times a single Hi without exposing the reply or creating a chat session",async t=>{
  const {post,credentials}=await fixture(t);
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls.push({url,options});
    return Response.json({choices:[{message:{content:"private response"}}]});
  });
  const data={credentials,consent:true,text:"private input"};
  for(const headers of [{"x-admin":""},{origin:"https://example.invalid"},{"x-preview":"wrong"}])
    assert.equal((await post("probe",data,headers)).status,403);
  assert.equal((await post("probe",{credentials})).status,400);
  for(const bad of [{model:" "},{base:"http://example.invalid"},{key:""},{base:"https://name:pass@example.invalid"}])
    assert.equal((await post("probe",{...data,credentials:{...credentials,...bad}})).status,400);
  assert.equal(calls.length,0);
  const result=await (await post("probe",data)).json();
  assert.deepEqual(Object.keys(result),["elapsedMs"]);
  assert.ok(Number.isInteger(result.elapsedMs)&&result.elapsedMs>0);
  assert.equal(calls.length,1);
  const {url,options}=calls[0];
  assert.equal(url,"https://model.invalid/v1/chat/completions");
  assert.equal(options.redirect,"manual");
  assert.equal(options.headers.Authorization,"Bearer "+credentials.key);
  const body=JSON.parse(options.body);
  assert.equal(body.model,credentials.model);
  assert.equal(body.messages.length,2);
  assert.equal(body.messages.at(-1).content,"Hi");
  assert.doesNotMatch(options.body,/private input|test-only-value/);
  assert.equal((await post("message",{text:"Hi"})).status,410);
});

test("probe errors distinguish service failures, timeout, bad responses and auth without upstream text",async t=>{
  const {post,credentials}=await fixture(t);
  let failure;
  t.mock.method(globalThis,"fetch",async()=>{
    if(failure instanceof Error)throw failure;
    return new Response("test-only-value",{status:failure});
  });
  for(const [code,result] of [[401,{status:"401"}],[429,{status:"429"}],[500,{reason:"probeServer"}],
    [302,{reason:"probeRejected"}],[200,{reason:"probeResponse"}],
    [new DOMException("test-only-value","TimeoutError"),{reason:"probeTimeout"}],
    [new TypeError("fetch failed"),{reason:"probeNetwork"}]]){
    failure=code;
    const response=await post("probe",{credentials,consent:true});
    assert.equal(response.status,400);
    assert.deepEqual(await response.json(),result);
  }
});

test("no-model probe checks only the model list and never claims chat success",async t=>{
  const {post,credentials}=await fixture(t);
  const calls=[];
  let status=200;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls.push({url,options});
    return Response.json({data:[{id:"demo"}]},{status});
  });
  const probe=()=>post("probe",{credentials:{...credentials,model:""},consent:true});
  const result=await (await probe()).json();
  assert.equal(result.list,true);
  assert.ok(result.elapsedMs>0);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,"https://model.invalid/v1/models");
  assert.equal(calls[0].options.redirect,"manual");
  assert.equal(calls[0].options.body,undefined);
  status=404;
  assert.deepEqual(await (await probe()).json(),{reason:"probeList"});
});

test("feature checks require management, consent and one configured route, using synthetic samples only",async t=>{
  const {post,credentials,dir}=await fixture(t,{remote:true});
  const calls=[];
  let scenario="";
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    const body=JSON.parse(options.body);
    calls.push({url,body,auth:options.headers.Authorization});
    if(scenario==="reject")return new Response("private failure test-only-value",{status:403});
    if(scenario==="bad")return new Response("ID3invalid");
    if(url.endsWith("/audio/speech")){
      const frame=Buffer.alloc(144);
      frame.writeUInt32BE(0xfff364c0);
      return new Response(Buffer.concat(Array(42).fill(frame)));
    }
    if(url.endsWith("/images/generations"))return Response.json({data:[{b64_json:stickers.hug}]});
    if(url.endsWith("/responses"))return Response.json({output_text:body.input[0].content[0].type==="input_audio"?"2":'["orchard"]'});
    return Response.json({choices:[{message:{content:scenario==="wrong"?"orange":"blue"}}]});
  });
  const draft={op:"diagnose",scope:"draft",credentials,extras:{pdfModel:"reader",imageModel:"canvas",voice:"custom"},
    services:{speech:{base:"https://speech.invalid/v1",key:"other-key",model:"say",consent:true}}};
  assert.equal((await post("control",draft,{"x-admin":""})).status,403);
  const report=await (await post("control",draft)).json();
  assert.equal(report.remote,true);
  assert.equal(report.rows.length,6);
  assert.doesNotMatch(JSON.stringify(report),/test-only-value|other-key/);
  assert.equal(report.rows.find(r=>r.key==="speech").host,"speech.invalid");
  const probe=(key,data={})=>post("control",{op:"probeFeature",key,ticket:report.ticket,consent:true,...data});
  for(const args of [["speech",{consent:false}],["speech",{ticket:"expired"}],["other"]])
    assert.equal((await probe(...args)).status,400);
  assert.equal(calls.length,0);
  for(const key of ["chat","vision","audio","pdf","image","speech"]){
    const result=await (await probe(key)).json();
    assert.equal(result.mode,"passed",key+" "+JSON.stringify(result));
    assert.doesNotMatch(JSON.stringify(result),/other-key|test-only-value|base64/);
  }
  assert.equal(calls.length,6);
  assert.equal(calls.at(-1).auth,"Bearer other-key");
  assert.equal(calls.at(-1).url,"https://speech.invalid/v1/audio/speech");
  assert.equal(calls.at(-1).body.voice,"custom");
  assert.equal(calls.at(-1).body.model,"say");
  assert.ok(calls.slice(0,5).every(c=>c.auth==="Bearer test-only-value"&&c.url.startsWith("https://model.invalid/v1/")));
  assert.equal(calls[1].body.messages.at(-1).content[1].image_url.url.startsWith("data:image/png;base64,"),true);
  assert.match(calls[2].body.input[0].content[0].audio_url,/^data:audio\/wav/);
  assert.match(Buffer.from(calls[3].body.input[0].content[0].file_data.split(",")[1],"base64").toString(),/orchard/);
  scenario="wrong";
  assert.equal((await (await probe("vision")).json()).mode,"uncertain");
  scenario="bad";
  assert.equal((await (await probe("speech")).json()).mode,"failed");
  scenario="reject";
  const failure=await (await probe("speech")).json();
  assert.equal(failure.status,403);
  assert.doesNotMatch(JSON.stringify(failure),/private failure|test-only-value/);
  const empty=await (await post("control",{op:"diagnose",scope:"draft",credentials})).json();
  assert.equal(empty.rows.find(r=>r.key==="speech").mode,"missing");
  assert.equal((await probe("speech",{ticket:empty.ticket})).status,400);
  assert.equal((await probe("chat")).status,400);
  assert.equal(calls.length,9);
  const proposed=await (await post("control",{op:"diagnose",scope:"draft",tryMain:true,credentials})).json();
  assert.deepEqual(proposed.candidates,["speech","image","pdf"]);
  assert.ok(proposed.rows.every(r=>r.model===credentials.model));
  scenario="";
  assert.equal((await (await probe("speech",{ticket:proposed.ticket})).json()).mode,"passed");
  assert.equal(calls.at(-1).body.model,credentials.model);
  assert.equal(calls.at(-1).url,"https://model.invalid/v1/audio/speech");
  await assert.rejects(readFile(join(dir,".alex-local","settings.json")));
});

test("linked cloud media diagnostics respect runtime defaults, explicit overrides and hidden settings",async()=>{
  const {diagnostics}=await import("./cloud-discovery.js");
  const {inspectRoutes}=await import("./diagnostics.js");
  const {speechModel,imageModel}=await import("./media.js");
  const ai={name:"AI",type:"ai"};
  const inspect=(...bindings)=>{
    const cloud={...diagnostics(bindings),linked:true};
    return Object.fromEntries(inspectRoutes({...cloud.vars,MODEL:"saved"},cloud).map(r=>[r.key,r]));
  };
  const runtime={AI:{run:()=>assert.fail("must not generate media")}};
  const plain=(name,text)=>({name,type:"plain_text",text});
  const secret=name=>({name,type:"secret_text",text:"must-not-leak"});
  const defaults=inspect(ai,plain("TTS_VOICE","custom"));
  assert.equal(defaults.speech.voice,"custom");
  for(const [key,field,model] of [["speech","TTS_MODEL",speechModel(runtime)],["image","IMAGE_MODEL",imageModel(runtime)]]){
    const row=defaults[key];
    assert.equal(row.mode,"remote");
    assert.equal(row.host,"Workers AI");
    assert.equal(row.model,model);
    assert.equal(row.defaultModel,true);
    assert.equal(inspect()[key].mode,"missing");
    assert.equal(inspect(plain(field,model))[key].mode,"missing");
    assert.equal(inspect(ai,plain(field,"disabled"))[key].mode,"disabled");
    assert.equal(inspect(ai,plain(field,"@cf/invalid"))[key].mode,"unsupported");
    const custom=inspect(ai,plain(field,"custom-model"))[key];
    assert.equal(custom.model,"custom-model");
    assert.equal(custom.defaultModel,false);
    for(const name of [field,"SERVICE_"+key.toUpperCase(),"MEDIA_SERVICES"]){
      const hidden=inspect(ai,secret(name));
      assert.deepEqual(hidden[key],{key,mode:"unknown"});
      assert.doesNotMatch(JSON.stringify(hidden),/must-not-leak/);
    }
  }
});

test("cloud preflight never offers a local call for Workers AI and treats unknown secrets conservatively",async t=>{
  const {post,credentials}=await fixture(t);
  const {inspectRoutes}=await import("./diagnostics.js");
  const {makeConfig}=await import("./config.js");
  const extras={workersAI:true,speechModel:"@cf/deepgram/aura-2-en"};
  const result=await (await post("control",{op:"diagnose",scope:"draft",cloud:true,extras,credentials})).json();
  assert.equal(result.rows.find(r=>r.key==="speech").mode,"remote");
  const rows=inspectRoutes({...makeConfig(extras).vars,MODEL:"saved"},{settings:extras,independent:["image"]});
  assert.ok(rows.every(r=>r.mode!=="test"));
  assert.equal(rows.find(r=>r.key==="image").mode,"unknown");
  assert.equal(rows.find(r=>r.key==="pdf").mode,"remote");
});

test("SSH update capability is short-lived, edition specific, and restricted to the approved tunnel",async t=>{
  let now=Date.now();
  t.mock.method(Date,"now",()=>now);
  const remote=await fixture(t,{remote:true,terminal:()=>{},switchVersion:()=>assert.fail("not approved")});
  const local=await fixture(t,{tunnelPort:remote.server.address().port});
  const begin=await (await local.post("tunnel",{op:"begin",channel:"update"})).json();
  assert.equal((await local.post("server-update",{op:"check"})).status,400);
  assert.equal((await remote.post("paired-update",{op:"check"},{"x-alex-tunnel":"1"})).status,403);
  assert.ok(remote.confirm(begin.code));
  assert.deepEqual(await (await local.post("tunnel",{op:"poll",id:begin.id})).json(),{updateConnected:true});
  assert.equal((await (await local.post("init")).json()).pairedServer,true);
  assert.equal((await local.post("server-update",{op:"check"},{"x-admin":""})).status,403);
  assert.equal((await local.post("server-update",{op:"install",confirm:"1.0.0"})).status,400);
  now+=900001;
  assert.equal((await (await local.post("init")).json()).pairedServer,false);
  assert.equal((await local.post("server-update",{op:"check"})).status,400);
});
