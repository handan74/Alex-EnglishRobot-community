import {createHash} from "node:crypto";
import {discovery,diagnostics} from "./cloud-discovery.js";
import {cloudLife} from "./cloud-life.js";
import {cloudTools} from "./cloud-tools.js";
import {accounts,checkedTarget,deploy,run} from "./installer.js";
import {services} from "./services.js";
import {validateTarget,makeConfig,validateOptions} from "./config.js";
import {generate} from "./worker.js";
import {version} from "./release-info.js";
import {rank} from "./source-update.js";
import {join,resolve} from "node:path";
import {lstatSync,mkdirSync,readFileSync,writeFileSync,readdirSync,renameSync} from "node:fs";
const fail=reason=>{throw Object.assign(Error("Cloud configuration failed"),{reason})};
const exists=path=>lstatSync(path,{throwIfNoEntry:false});
const safeWrite=(path,data)=>writeFileSync(path,JSON.stringify(data,null,2)+"\n",{mode:0o600,flag:"wx"});
const id=()=>crypto.randomUUID().replaceAll("-","").slice(0,24);

export function cloudControl(root,code=root){
  const folder=join(root,".alex-local"),file=join(folder,"target.json"),settings=join(folder,"settings.json");
  const tools=cloudTools(code);
  async function production(target,profile=false){
    const args=["--name",target.name,"--json"];
    const current=JSON.parse(await run(["deployments","status",...args]));
    const live=current.versions?.[0];
    if(current.versions?.length!==1||live.percentage!==100||!/^[-a-f0-9]{32,36}$/i.test(live.version_id))fail("cloudSplit");
    const item=JSON.parse(await run(["versions","view",live.version_id,...args]));
    if(item.id!==live.version_id)fail("cloudChanged");

    const tag=item.annotations?.["workers/tag"];
    const value=tag?.startsWith("alex-")?tag.slice(5):"";
    const installed=rank(value)>=0n?value:"";
    if(profile)return {origin:diagnostics(item.resources?.bindings||[]).profileOrigin,current:installed};
    return {target:target.name,current:installed,build:version,revision:item.id,
      blocked:rank(installed)>rank(version)||!!installed&&!installed.includes("-rc.")&&version.includes("-rc.")};
  }
  const special=null;
  const finder=discovery(run,accounts,special);
  function record(){
    if(!exists(file))return;
    if(!exists(folder)?.isDirectory()||!exists(file).isFile()||exists(file).size>2048)fail("storage");
    return JSON.parse(readFileSync(file,"utf8"));
  }
  const snapshot=()=>createHash("sha256").update(readFileSync(file)).update("\0")
    .update(!record().linked?readFileSync(settings):"").digest("hex");
  let plan;
  function check(){
    if(tools.busy)fail("toolBusy");
    if(resolve(code)!==process.cwd()||!exists(join(code,"node_modules","wrangler","bin","wrangler.js")))fail("wrangler");
    if((exists(folder)&&!exists(folder).isDirectory())||[file,settings].some(f=>exists(f)&&!exists(f).isFile()))fail("storage");
  }
  const pending=()=>!exists(file)&&exists(folder)?readdirSync(folder).filter(n=>/^alex-[a-f0-9]{24}\.json$/.test(n)):[];
  async function recover(){
    const records=pending();
    if(!records.length)return;
    if(records.length!==1||!exists(settings))fail("incomplete");
    const path=join(folder,records[0]);
    if(!exists(path).isFile())fail("storage");
    try{
      const {target}=await checkedTarget(path);
      if(target.name+".json"!==records[0])fail("incomplete");
      validateOptions(JSON.parse(readFileSync(settings,"utf8")));
      safeWrite(file,target);
      return true;
    }catch{fail("incomplete")}
  }
  function clear(){special?.clear();finder.reset();clearTimeout(plan?.timer);plan=null}
  return {
    clear,tools,
    async lifecycle(action,expected,valid){
      check();
      return cloudLife(record(),action,expected,{run,accounts},valid);
    },
    summary(){
      try{
        const ref=record();
        if(ref&&/^[a-z0-9-]{1,63}$/.test(ref.name))
          return {target:ref.name,linked:!!ref.linked,legacy:!!(ref.linked&&ref.legacy&&special)};
      }catch{}
    },
    async settingsTarget(){
      check();
      const ref=record(),stamp=snapshot();
      const found=ref.linked?await finder.verify(ref):null;
      const {origin,current}=found?{origin:found.report.profileOrigin,current:found.live.current}:
        await production((await checkedTarget(file)).target,true);
      if(snapshot()!==stamp)fail("cloudChanged");
      // RC.27 has the device API but its inbound privacy filter rejects /approve.
      return {origin,stamp,upgrade:rank(current)<=rank("0.6.3-rc.27")};
    },
    currentSettings(stamp){
      try{return snapshot()===stamp}catch{return false}
    },
    preferences(){
      if(!exists(folder)?.isDirectory()||!exists(file)?.isFile()||!exists(settings)?.isFile()||this.summary()?.linked)return;
      try{
        const {nickname,style,level}=validateOptions(JSON.parse(readFileSync(settings,"utf8")));
        return {nickname,style,level};
      }catch{return}
    },
    async execute(data,qqCredentials){
      if(["cloudCheck","cloudInstall","cloudProgress"].includes(data.op))return tools.status(data.op);
      check();
      try{
        if(data.op==="cloudLogin")await run(["login"]);
        if(data.op==="cloudLink"){
          if(exists(file)||pending().length)fail("other");
          const {ref,live,report}=await finder.link(data);
          mkdirSync(folder,{recursive:true,mode:0o700});
          safeWrite(file,ref);
          clear();
          return {...live,linked:true,qq:report.qq};
        }
        const ref=record();
        if(data.op==="cloudUpgrade"&&data.snapshot&&snapshot()!==data.snapshot)fail("cloudChanged");
        if(ref?.linked){
          const result=await finder.manage(ref,data);
          return data.op==="cloudVersion"?{...result,snapshot:snapshot()}:result;
        }
        if(["cloudLogin","cloudList","cloudInspect"].includes(data.op)){
          const recovered=data.op==="cloudInspect"?false:await recover();
          if(data.op==="cloudInspect"&&!exists(file))fail("missing");
          if(exists(file)){
            const {target,secrets}=await checkedTarget(file);
            const saved=validateOptions(JSON.parse(readFileSync(settings,"utf8")));
            return {target:target.name,qq:secrets.includes("QQ_CONFIG"),settings:saved,recovered,
              independent:["audio","vision","speech","image","pdf"].filter(k=>secrets.includes("SERVICE_"+k.toUpperCase()))};
          }
          clear();
          return await finder.list();
        }
        if(data.op==="cloudVersion"||data.op==="cloudUpgrade"){
          const {target}=await checkedTarget(file);
          const live=await production(target);
          if(data.op==="cloudVersion")return {...live,snapshot:snapshot()};
          if(data.confirm!==target.name||data.build!==version||data.revision!==live.revision||
            rank(live.current)>=rank(version)||live.current&&!live.current.includes("-rc.")&&version.includes("-rc."))fail("cloudChanged");
          const config=makeConfig(JSON.parse(readFileSync(settings,"utf8")));
          try{
            await deploy(target,config);
            const verified=await production((await checkedTarget(file)).target);
            if(verified.target!==target.name||verified.current!==version||verified.revision===live.revision)fail("cloudVerify");
            return verified;
          }catch{fail("cloudVerify")}
        }
        if(data.op==="cloudUpdate"){
          const {target}=await checkedTarget(file);
          if(data.confirm!==target.name)fail("confirm");
          const prior=validateOptions(JSON.parse(readFileSync(settings,"utf8")));
          const updated=validateOptions({...prior,...data.choice,...data.extras,customDomain:false});
          const config=makeConfig(updated);
          if(updated.profileOrigin!==prior.profileOrigin&&data.domainConsent!==true)fail("domain");
          if(updated.profileOrigin && (data.bindDomain===true||prior.customDomain&&updated.profileOrigin===prior.profileOrigin)){
            updated.customDomain=true;
            if(data.bindDomain&&data.domainConsent!==true)fail("domain");
            config.routes=[{pattern:new URL(updated.profileOrigin).hostname,custom_domain:true}];
          }
          if(!updated.profileOrigin)updated.customDomain=false;
          const changes=services(data.services);
          const secrets={};
          for(const k of Object.keys(data.services||{}))secrets["SERVICE_"+k.toUpperCase()]=JSON.stringify(changes[k]||null);
          if(data.credentials){
            // Never move a previously configured document or paid output to another provider.
            config.vars.PDF_MODEL=updated.pdfModel="";
            config.vars.AUDIO_MODEL=updated.audioModel="";
            config.vars.VISION_MODEL=updated.visionModel="";
            config.vars.TTS_MODEL=updated.speechModel="disabled";
            config.vars.IMAGE_MODEL=updated.imageModel="disabled";
            const model=data.provider(data.credentials,true);
            await generate(model,[],"Hi");
            Object.assign(secrets,model);
          }
          const staged=join(folder,"pending-"+id()+".json");
          safeWrite(staged,updated);
          await deploy(target,config,Object.keys(secrets).length?secrets:undefined);
          renameSync(staged,settings);
          return {deployed:target.name,origin:updated.profileOrigin};
        }
        if(data.op==="cloudQQ"){
          const {target,secrets}=await checkedTarget(file);
          if(data.join!==true)fail("consent");
          if(data.confirm!==target.name||secrets.includes("QQ_CONFIG"))fail("confirm");
          const qq={...await qqCredentials(data),single:true};
          await run(["secret","put","QQ_CONFIG","--name",target.name],JSON.stringify(qq));
          return {deployed:target.name,pair:qq.pairCode};
        }
        if(data.op==="cloudDeploy"){
          if(!plan?.wx||exists(file)||plan.target.name!==data.confirm)fail("confirm");
          const {target,choice,original,independent,model,wx}=plan;
          validateTarget(target,await accounts());
          mkdirSync(folder,{recursive:true,mode:0o700});
          if(exists(settings)){
            const saved=JSON.parse(readFileSync(settings,"utf8"));
            if(JSON.stringify(saved)!==JSON.stringify(original))fail("preferences");
            if(JSON.stringify(choice)!==JSON.stringify(original)){
              const staged=join(folder,"pending-"+id()+".json");
              safeWrite(staged,choice);
              renameSync(staged,settings);
            }
          }else safeWrite(settings,choice);
          clear();
          process.env.CLOUDFLARE_ACCOUNT_ID=target.account;
          safeWrite(join(folder,target.name+".json"),target);
          await deploy(target,makeConfig(choice),{...model,...wx,...independent,[target.marker]:"installed"});
          safeWrite(file,target);
          return {deployed:target.name};
        }
        fail("invalid");
      }catch(e){if(e.reason)throw e;fail("cloud")}
    },
    async prepare(data,provider,choices){
      check();
      clear();
      if(exists(file))fail("other");
      if(pending().length)fail("incomplete");
      const choice=choices(data.choice);
      if(exists(settings)&&JSON.stringify(JSON.parse(readFileSync(settings,"utf8")))!==JSON.stringify(choice))fail("preferences");
      const target=validateTarget({account:data.account,name:"alex-"+id(),marker:"INSTALL_"+id().toUpperCase()},await accounts());
      const model=provider(data.credentials,true);
      const extra=Object.fromEntries(["visionModel","audioModel","pdfModel","imageModel","speechModel","voice","workersAI","initialVision","initialAudio"]
        .filter(k=>data.extras?.[k]!==undefined&&data.extras[k]!==""&&data.extras[k]!=="disabled"&&data.extras[k]!==false)
        .map(k=>[k,data.extras[k]]));
      validateOptions({...choice,...extra});
      const independent=Object.fromEntries(Object.entries(services(data.services)).map(([k,v])=>["SERVICE_"+k.toUpperCase(),JSON.stringify(v)]));
      await generate(model,[],"Hi");
      plan={target,original:choice,choice:{...choice,...extra},independent,model,timer:setTimeout(clear,10*60000)};
      plan.timer.unref();
    },
    bind(wx){
      if(!plan)fail("expired");
      plan.wx=wx;
      return {target:plan.target.name,account:plan.target.account};
    }
  };
}
