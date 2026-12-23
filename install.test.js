import {cloudTools} from "./cloud-tools.js";
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {discovery} from "./cloud-discovery.js";
import {makeConfig} from "./config.js";
import {cloudControl} from "./cloud.js";
import {main} from "./installer.js";

test("isolated CLI exercise covers first install, refusal, upgrade, model switch and aborted replacement",async t=>{
  const root=process.cwd();
  const sandbox=mkdtempSync(join(tmpdir(),"alex-test-"));
  const original=process.env.CLOUDFLARE_ACCOUNT_ID;
  process.chdir(sandbox);
  try {
    mkdirSync("node_modules/wrangler/bin",{recursive:true});
    writeFileSync("node_modules/wrangler/bin/wrangler.js",`
      const fs=require("node:fs");
      const args=process.argv.slice(2);
      const field=key=>args[args.indexOf(key)+1];
      const read=f=>JSON.parse(fs.readFileSync(f));
      const log=obj=>console.log(JSON.stringify(obj));
      if(process.env.WRANGLER_WRITE_LOGS!=="false")process.exit(9);
      if(args[0]==="login")log({});
      else if(args[0]==="auth"&&args[1]==="token")log({type:"oauth",token:"fake-credential"});
      else if(args[0]==="whoami")log({loggedIn:true,accounts:[{id:"a".repeat(32),name:"Test"}]});
      else if(args[0]==="deployments"&&args[1]==="status"){
        const state=read("state.json");
        log({versions:[{version_id:String(state.attempt).padStart(32,"a"),percentage:state.split?50:100}]});
      }else if(args[0]==="versions"&&args[1]==="view"){
        const state=read("state.json");
        log({id:args[2],annotations:{"workers/tag":state.tag},resources:{bindings:[
          {name:"PROFILE_ORIGIN",type:"plain_text",text:state.origin||""},
          {name:"CHAT",type:"durable_object_namespace",class_name:"EnglishChat",namespace_id:"f".repeat(32)},
          {name:"ALEX_EDITION",type:"plain_text",text:state.edition},
          ...state.keys.map(name=>({name,type:"secret_text"}))
        ]}});
      }else if(args[0]==="secret" && args[1]==="list")log(read("state.json").keys.map(name=>({name})));
      else if(args[0]==="secret" && args[1]==="put"){
        const cfg=JSON.parse(fs.readFileSync(0,"utf8"));
        if(!cfg.single)process.exit(5);
        const state=read("state.json");
        state.keys.push("QQ_CONFIG");
        fs.writeFileSync("state.json",JSON.stringify(state));
      }
      else if(args[0]==="deploy"){
        const config=read(field("--config"));
        if(config.name!==field("--name") || !args.includes("--keep-vars"))process.exit(2);
        const previous=fs.existsSync("state.json")&&read("state.json");
        const prior=previous?.name===config.name?previous:{keys:[],attempt:0};
        const sent=args.includes("--secrets-file")?Object.keys(read(field("--secrets-file"))):[];
        fs.writeFileSync("state.json",JSON.stringify({name:config.name,keys:[...new Set(prior.keys.concat(sent))],sent,
          origin:config.vars.PROFILE_ORIGIN,edition:config.vars.ALEX_EDITION,tag:field("--tag"),attempt:prior.attempt+1,path:field("--config"),tmp:sent.length?field("--secrets-file"):null}));
      } else process.exit(3);
    `);
    t.mock.method(console,"log",()=>{});
    let pairs=0;
    let listed=[];
    const fetchMock=t.mock.method(globalThis,"fetch",async url=>{
      const path=new URL(url).pathname;
      if(path.endsWith("/workers/workers"))return Response.json({success:true,result:listed,result_info:{page:1,total_pages:listed.length}});
      if(path.endsWith("/get_bot_qrcode"))return Response.json({qrcode:"test",qrcode_img_content:"test"});
      if(path.endsWith("/get_qrcode_status")){
        pairs++;
        return Response.json({status:"confirmed",ilink_user_id:"fake",bot_token:"fake"});
      }
      if(path.endsWith("/models"))return Response.json({data:[]});
      if(path.endsWith("/chat/completions"))return Response.json({choices:[{message:{content:"Hi!"}}]});
      throw Error("Unexpected endpoint");
    });
    const prompt=async msg=>{
      const name=msg.match(/alex-[a-f0-9]{24}/)?.[0];
      if(msg.includes("REPLACE"))return "CANCEL";
      if(name)return name;
      if(msg.includes("HTTPS"))return "https://example.invalid/v1";
      if(msg.includes("YES"))return "YES";
      if(msg.includes("API Key"))return "fixture";
      return "1";
    };
    const state=()=>JSON.parse(readFileSync("state.json"));
    await main("install",prompt);
    const first=state();
    assert.equal(pairs,1);
    assert.ok(first.sent.includes("BINDING_ID"));
    assert.ok(!existsSync(first.tmp)&&!existsSync(first.path));
    assert.doesNotMatch(readFileSync(".alex-local/target.json","utf8"),/fixture|fake/);
    await assert.rejects(main("install",prompt));
    await main("replace",prompt);
    const calls=fetchMock.mock.callCount();
    await main("upgrade",prompt);
    assert.equal(state().attempt,2);
    assert.equal(state().name,first.name);
    assert.deepEqual(state().sent,[]);
    assert.equal(fetchMock.mock.callCount(),calls);
    await main("model",prompt);
    assert.deepEqual(state().sent.sort(),["API_BASE","API_KEY","MODEL"]);
    assert.equal(pairs,1);
    writeFileSync("state.json",JSON.stringify({...state(),keys:first.keys.filter(k=>!k.startsWith("INSTALL_"))}));
    await assert.rejects(main("upgrade",prompt));
    assert.equal(state().attempt,3);
    const cloud=cloudControl(sandbox);
    await assert.rejects(cloud.execute({op:"cloudList"}));
    rmSync(".alex-local/target.json");
    await assert.rejects(cloud.execute({op:"cloudList"}),{reason:"incomplete"});
    writeFileSync("state.json",JSON.stringify(first));
    const recovered=await cloud.execute({op:"cloudList"});
    assert.equal(recovered.recovered,true);
    assert.equal(recovered.target,first.name);
    assert.equal(state().attempt,1);
    await assert.rejects(cloud.execute({op:"cloudUpdate",confirm:"wrong"}));
    await cloud.execute({op:"cloudUpdate",confirm:first.name,extras:{companion:true,profileOrigin:"https://test.invalid",shared:true},domainConsent:true});
    assert.equal((await cloud.execute({op:"cloudList"})).settings.companion,true);
    const deployed=state();
    writeFileSync("state.json",JSON.stringify({...deployed,tag:"alex-0.6.3-rc.27"}));
    assert.equal((await cloud.settingsTarget()).upgrade,true);
    writeFileSync("state.json",JSON.stringify({...deployed,tag:"alex-0.6.3-rc.28"}));
    const settingsTarget=await cloud.settingsTarget();
    writeFileSync("state.json",JSON.stringify(deployed));
    assert.equal(settingsTarget.origin,"https://test.invalid");
    assert.equal(settingsTarget.upgrade,false);
    assert.equal(cloud.currentSettings(settingsTarget.stamp),true);
    await cloud.execute({op:"cloudUpdate",confirm:first.name,domainConsent:true,bindDomain:true,
      services:{audio:{base:"https://speech.invalid/v1",model:"audio",key:"separate-key",consent:true}}});
    const configured=await cloud.execute({op:"cloudList"});
    assert.ok(configured.settings.customDomain);
    assert.deepEqual(configured.independent,["audio"]);
    assert.doesNotMatch(readFileSync(".alex-local/settings.json","utf8"),/separate-key/);
    await cloud.execute({op:"cloudUpdate",confirm:first.name,domainConsent:true,
      extras:{shared:false,profileOrigin:"",companion:false}});
    assert.equal((await cloud.execute({op:"cloudList"})).settings.customDomain,false);
    assert.equal(cloud.currentSettings(settingsTarget.stamp),false);
    assert.equal((await cloud.settingsTarget()).origin,"");
    rmSync(".alex-local/target.json");
    rmSync(".alex-local/"+first.name+".json");
    rmSync(".alex-local/settings.json");
    listed=[{name:first.name}];
    const found=await cloud.execute({op:"cloudLogin"});
    assert.equal(found.matches.length,1);
    assert.ok(!existsSync(".alex-local/target.json"));
    const link={op:"cloudLink",ticket:found.matches[0].ticket,confirm:first.name};
    assert.equal((await cloud.execute(link)).target,first.name);
    const fresh=cloudControl(sandbox);
    assert.deepEqual(fresh.summary(),{target:first.name,linked:true,legacy:false});
    assert.equal((await fresh.execute({op:"cloudInspect"})).target,first.name);
    assert.doesNotMatch(readFileSync(".alex-local/target.json","utf8"),/INSTALL_|fake|TOKEN|API_KEY|MODEL/);
    assert.ok(!existsSync(".alex-local/settings.json"));
    await assert.rejects(fresh.execute(link));
    await assert.rejects(fresh.execute({op:"cloudUpdate",confirm:first.name}));
    await assert.rejects(main("upgrade",prompt));
    rmSync(".alex-local/target.json");
    listed=[];
    const {accounts}=await cloud.execute({op:"cloudList"});
    await cloud.prepare({account:accounts[0].id,extras:{speechModel:"speech",voice:"example",initialVision:true,initialAudio:true},
      services:{image:{base:"https://art.invalid/v1",key:"media-fixture",model:"example",consent:true}}},()=>({API_BASE:"https://example.invalid/v1",MODEL:"demo",API_KEY:"fixture"}),()=>({}));
    const {target}=cloud.bind({OWNER:"owner",WX_TOKEN:"demo",BINDING_ID:"example",WX_ORIGIN:"https://ilinkai.weixin.qq.com"});
    await assert.rejects(cloud.execute({op:"cloudDeploy",confirm:"wrong"}));
    assert.equal((await cloud.execute({op:"cloudDeploy",confirm:target})).deployed,target);
    const inspected=await cloud.execute({op:"cloudInspect"});
    assert.equal(inspected.settings.speechModel,"speech");
    assert.equal(inspected.settings.initialVision,true);
    assert.equal(inspected.settings.initialAudio,true);
    assert.equal(makeConfig(inspected.settings).vars.ALEX_INITIAL_AUDIO,"on");
    assert.equal(makeConfig(inspected.settings).vars.ALEX_INITIAL_VISION,"on");
    assert.deepEqual(inspected.independent,["image"]);
    assert.doesNotMatch(JSON.stringify(inspected)+readFileSync(".alex-local/settings.json","utf8"),/media-fixture/);
    await assert.rejects(cloud.execute({op:"cloudQQ",confirm:target}));
    const setupQQ={op:"cloudQQ",confirm:target,join:true};
    await cloud.execute(setupQQ,async()=>({pairCode:"demo"}));
    assert.equal((await cloud.execute({op:"cloudList"})).qq,true);
    await assert.rejects(cloud.execute(setupQQ));
    const saved=state();
    writeFileSync("state.json",JSON.stringify({...saved,split:true}));
    await assert.rejects(cloud.execute({op:"cloudVersion"}),{reason:"cloudSplit"});
    writeFileSync("state.json",JSON.stringify({...saved,tag:"alex-0.6.3-rc.12"}));
    const live=await cloud.execute({op:"cloudVersion"});
    assert.equal(live.current,"0.6.3-rc.12");
    const upgrade={op:"cloudUpgrade",confirm:live.target,revision:live.revision,build:live.build};
    await assert.rejects(cloud.execute({...upgrade,revision:"stale"}),{reason:"cloudChanged"});
    await assert.rejects(cloud.execute({...upgrade,confirm:"wrong"}),{reason:"cloudChanged"});
    assert.equal((await cloud.execute(upgrade)).current,live.build);
    assert.deepEqual(state().sent,[]);
    assert.deepEqual(state().keys,saved.keys);
    await assert.rejects(cloud.execute(upgrade),{reason:"cloudChanged"});
    rmSync(".alex-local/settings.json");
    await assert.rejects(main("upgrade",prompt));
  } finally {
    process.chdir(root);
    if(original===undefined)delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID=original;
    rmSync(sandbox,{recursive:true,force:true});
  }
});

test("account discovery is paginated, verifies the edition and namespace, and rechecks before adopting or upgrading",async t=>{
  const account="d".repeat(32),name="alex-"+"a".repeat(24),namespace="c".repeat(32);
  const entries=async()=>[{id:account,name:"Fixture"}];
  let revision="a".repeat(32),changed=false,wrong=false,denied=false,uploads=0,deployments=0,annotations;
  const candidate="b".repeat(32),other="alex-"+"f".repeat(24);
  const run=async(args,input,selected)=>{
    assert.equal(selected,account);
    assert.equal(input,undefined);
    const value=flag=>args[args.indexOf(flag)+1];
    if(args[0]==="auth")return JSON.stringify({type:"oauth",token:"test-only-token"});
    if(args[0]==="deployments")return JSON.stringify({versions:[{version_id:revision,percentage:100}]});
    if(args[1]==="view"){
      const mine=value("--name")===name;
      return JSON.stringify({id:args[2],annotations:args[2]===candidate?annotations:{"workers/tag":"alex-0.6.3-rc.12"},resources:{bindings:[
        {name:"CHAT",type:"durable_object_namespace",class_name:"EnglishChat",namespace_id:changed?"1".repeat(32):namespace},
        {name:"ALEX_EDITION",type:"plain_text",text:mine&&!wrong?makeConfig().vars.ALEX_EDITION:"wrong"},
        {name:"TTS_MODEL",type:"plain_text",text:"demo-speech"},
        ...["INSTALL_"+"D".repeat(24),"API_KEY","MODEL","API_BASE","WX_TOKEN","BINDING_ID","WX_ORIGIN","OWNER","QQ_CONFIG"]
          .map(name=>({name,type:"secret_text"}))
      ]}});
    }
    if(args[1]==="upload"){
      const config=JSON.parse(readFileSync(value("--config")));
      assert.equal(config.name,name);
      assert.ok(args.includes("--keep-vars"));
      for(const field of ["vars","routes","triggers","migrations"])assert.ok(!(field in config));
      annotations={"workers/tag":value("--tag"),"workers/message":value("--message")};uploads++;return "";
    }
    if(args[1]==="list")return JSON.stringify([{id:candidate,annotations}]);
    if(args[1]==="deploy"){revision=candidate;deployments++;return ""}
    throw Error("unsupported command");
  };
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer test-only-token");
    assert.equal(new URL(url).origin,"https://api.cloudflare.com");
    if(denied)return new Response("",{status:403});
    const page=Number(new URL(url).searchParams.get("page"));
    return Response.json({success:true,result:[{name:page===1?other:name}],result_info:{page,total_pages:2}});
  });
  const finder=discovery(run,entries);
  denied=true;await assert.rejects(finder.list(),{reason:"discovery"});denied=false;
  const found=await finder.list();
  assert.deepEqual(found.matches.map(m=>m.target),[name]);
  assert.doesNotMatch(JSON.stringify(found),/API_KEY|test-only-token|INSTALL_|demo-speech/);
  const connect=offer=>finder.link({ticket:offer.ticket,confirm:name});
  changed=true;await assert.rejects(connect(found.matches[0]),{reason:"cloudChanged"});changed=false;
  const offer=(await finder.list()).matches[0];
  const {ref}=await connect(offer);
  await assert.rejects(connect(offer));
  const inspect=()=>finder.manage(ref,{op:"cloudInspect"});
  assert.equal((await inspect()).vars.TTS_MODEL,"demo-speech");
  wrong=true;await assert.rejects(inspect());wrong=false;
  await assert.rejects(finder.manage(ref,{op:"cloudUpdate",confirm:name}));
  const live=await finder.manage(ref,{op:"cloudVersion"});
  const submit=()=>finder.manage(ref,{...live,confirm:name,op:"cloudUpgrade"});
  assert.equal(uploads,0);
  assert.equal((await submit()).current,live.build);
  await assert.rejects(submit());
  assert.equal(deployments,1);
});

function fixtureTools(t){
  const root=process.cwd(),dir=mkdtempSync(join(tmpdir(),"alex tools "));
  t.after(()=>{process.chdir(root);rmSync(dir,{recursive:true,force:true})});
  for(const file of ["package.json","package-lock.json"])writeFileSync(join(dir,file),readFileSync(file));
  process.chdir(dir);
  const version=JSON.parse(readFileSync("package-lock.json")).packages["node_modules/wrangler"].version;
  const entry=join(dir,"node_modules/wrangler/bin/wrangler.js");
  const installed=()=>{
    mkdirSync("node_modules/wrangler/bin",{recursive:true});
    writeFileSync(entry,"");
  };
  return {dir,version,entry,installed};
}

test("installation is explicit, single-flight and checks the pinned Wrangler before enabling login",async t=>{
  const {dir,entry,version,installed}=fixtureTools(t);
  const gate=Promise.withResolvers();
  const calls=[];
  const tools=cloudTools(dir,async(exe,args,opts)=>{
    calls.push({exe,args,opts});
    if(args[0]===entry)return {stdout:version+"\n"};
    await gate.promise;
    installed();
  });
  const progress=()=>tools.status("cloudProgress");
  tools.status("cloudCheck");
  await tools.wait();
  assert.deepEqual(progress(),{phase:"missing"});
  assert.equal(calls.length,0);
  tools.status("cloudInstall");
  await Promise.resolve();
  assert.equal(tools.status("cloudInstall").phase,"installing");
  assert.equal(tools.status("cloudCheck").phase,"installing");
  assert.equal(calls.length,1);
  const {args,opts}=calls[0];
  assert.equal(opts.shell,false);
  assert.equal(opts.cwd,dir);
  for(const flag of ["install","--ignore-scripts","--no-save","--include=dev","--global=false",dir])assert.ok(args.includes(flag));
  gate.resolve();
  await tools.wait();
  assert.deepEqual(progress(),{phase:"ready",version});
  tools.status("cloudInstall");
  await tools.wait();
  assert.equal(calls.length,3);
  for(const call of calls.slice(1)){
    assert.deepEqual(call.args,[entry,"--version"]);
    assert.equal(call.opts.env.WRANGLER_LOG,"log");
  }
});

test("failed installs expose only a retry reason and recover after verification",async t=>{
  const {dir,entry,version,installed}=fixtureTools(t);
  let failure;
  const tools=cloudTools(dir,async(exe,args)=>{
    if(args[0]===entry)return {stdout:failure?"0.0.0":version};
    if(failure)throw Object.assign(Error("private text"),{stderr:failure+" private text"});
    installed();
  });
  async function action(op){
    tools.status(op);
    await tools.wait();
    return tools.status("cloudProgress");
  }
  for(const [code,reason] of [["ENOTFOUND","toolNetwork"],["EPERM","toolAccess"],["ENOSPC","toolSpace"],["OTHER","toolInstall"]]){
    failure=code;
    assert.deepEqual(await action("cloudInstall"),{phase:"failed",reason});
  }
  installed();
  assert.deepEqual(await action("cloudCheck"),{phase:"failed",reason:"toolVerify"});
  failure=null;
  assert.deepEqual(await action("cloudInstall"),{phase:"ready",version});
});

test("GUI installation rejects changed dependency files and unrelated directories",async t=>{
  const {dir}=fixtureTools(t);
  let calls=0;
  const execute=()=>{calls++};
  assert.throws(()=>cloudTools(join(dir,"elsewhere"),execute).status("cloudInstall"),{reason:"toolPackage"});
  for(const file of ["package.json","package-lock.json"]){
    const original=readFileSync(file);
    writeFileSync(file,"{}");
    assert.throws(()=>cloudTools(dir,execute).status("cloudInstall"),{reason:"toolPackage"});
    writeFileSync(file,original);
  }
  assert.equal(calls,0);
});

test("lifecycle · cloud verification protects linked identities, changed deployments, shared resources and domains",async t=>{
  const {cloudLife}=await import("./cloud-life.js");
  const account="1".repeat(32),id="2".repeat(32),marker="INSTALL_"+"A".repeat(24),name="alex-"+"a".repeat(24);
  const ref={account,name,marker};
  let revision="3".repeat(32),stopped=false,candidate,number=1;
  const requests=[],routes=[],refs={domains:[],workers:[],durable_objects:[],queues:[],dispatch_namespace_outbounds:[]};
  const bindings=on=>[
    {name:"CHAT",type:"durable_object_namespace",class_name:"EnglishChat",namespace_id:"6".repeat(32)},
    {name:"ALEX_EDITION",type:"plain_text",text:makeConfig().vars.ALEX_EDITION},
    ...[marker,"WX_TOKEN","WX_ORIGIN","BINDING_ID","OWNER","API_KEY","MODEL","API_BASE","QQ_CONFIG"].map(name=>({name,type:"secret_text"})),
    ...(on?[{name:"ALEX_STOPPED",type:"plain_text",text:"on"}]:[])
  ];
  const run=async(args,input,a)=>{
    assert.equal(a,account);
    if(args[0]==="auth")return JSON.stringify({type:"oauth",token:"test-only-token"});
    if(args[0]==="deployments")return JSON.stringify({versions:[{version_id:revision,percentage:100}]});
    if(args[1]==="view")return JSON.stringify({id:args[2],annotations:{"workers/tag":"alex-0.6.3-rc.33"},resources:{bindings:bindings(args[2]===revision?stopped:!stopped)}});
    if(args[1]==="deploy"){assert.equal(args[2],candidate+"@100%");revision=candidate;stopped=!stopped;number++;return}
    throw Error("Unexpected command");
  };
  const ops={run,accounts:async()=>[{id:account}]};
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer test-only-token");
    const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/";
    assert.ok(url.startsWith(base));
    const path=url.slice(base.length);
    requests.push([options.method,path]);
    const ok=result=>Response.json({success:true,result});
    if(options.method==="DELETE"){
      assert.equal(path,"workers/"+id);
      return ok(null);
    }
    if(path==="workers/"+name)return ok({name,id,references:refs});
    if(path==="services/"+name+"/environments/production/routes?show_zonename=true")return ok(routes);
    if(path==="workers/"+id+"/versions/latest"){
      if(options.method==="GET")return ok({id:revision,number});
      assert.equal(options.method,"PATCH");
      assert.deepEqual(JSON.parse(options.body).env,{ALEX_STOPPED:stopped?null:{type:"plain_text",text:"on"}});
      candidate=crypto.randomUUID();
      return ok({id:candidate,number:number+1});
    }
    throw Error("Unexpected API path");
  });
  const runLife=(action,stamp)=>cloudLife(ref,action,stamp,ops);
  for(const wrong of [{...ref,linked:true},{...ref,legacy:true},{...ref,marker:"INSTALL_"+"B".repeat(24)}]){
    await assert.rejects(cloudLife(wrong,"destroy",null,ops));
  }
  const preview=await runLife("destroy");
  assert.equal(preview.qq,true);
  for(const rows of [routes,refs.domains,refs.workers,refs.durable_objects]){
    rows.push("protected");await assert.rejects(runLife("destroy",preview),{reason:"sharedBot"});rows.pop();
  }
  revision=crypto.randomUUID();
  await assert.rejects(runLife("destroy",preview),{reason:"cloudChanged"});
  assert.ok(requests.every(([method])=>method==="GET"));
  for(const next of [true,false]){
    const plan=await runLife("toggle");
    assert.equal((await runLife("toggle",plan)).stopped,next);
  }
  await runLife("destroy",await runLife("destroy"));
  assert.deepEqual(requests.filter(([method])=>method==="DELETE"),[["DELETE","workers/"+id]]);
});

test("lifecycle · suspended Worker ignores alarms and scheduled tasks",async()=>{
  const {EnglishChat}=await import("./worker.js");
  const chat=new EnglishChat({storage:{}},{ALEX_STOPPED:"on"});
  assert.equal((await chat.fetch(new Request("https://internal/tick"))).status,204);
  await chat.alarm();
  assert.equal(chat.running,false);
});
