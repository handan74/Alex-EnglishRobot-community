import {join} from "node:path";
import {mkdirSync} from "node:fs";
import {randomBytes} from "node:crypto";
import QRCode from "qrcode";
import {makeConfig,modelEndpoint,options as defaults} from "./config.js";
import {info,privateFile,openStore} from "./selfhost.js";
import {wechat,loginOrigin,trustedOrigin} from "./wechat.js";
import {qqConfig} from "./qq.js";
import {qqAccount} from "./qq-account.js";
import {EnglishChat,generate} from "./worker.js";
import {firstRun} from "./defaults.js";
import {internalOrigin,setupPages} from "./private.js";
import {scanner} from "./qq-scan.js";
import {FeatureChecks,channelFlags,inspectRoutes} from "./diagnostics.js";
import {services,visibleServices,prepareMedia} from "./services.js";
import {cloudControl} from "./cloud.js";

const minute=60000;
export function fail(reason){throw Object.assign(Error("Console request failed"),{reason})}
const required=(value,max=256)=>{
  if(typeof value!=="string"||!value.trim()||value.length>max)fail("fields");
  return value.trim();
};
export async function qqCredentials(data){
  const fields=[required(data.appId,24),required(data.secret,512),""];
  try{return await qqAccount(async()=>fields.shift())}catch{fail("qq")}
}

const initialSettings=["initialAudio","initialVision"];
const mediaSettings=["pdfModel","audioModel","visionModel","speechModel","voice","imageModel"];
function options(choice,extras={}){
  const settings={...choice,shared:true,profileOrigin:internalOrigin};
  for(const key of [...mediaSettings,"companion","think","speaking"]){
    if(Object.hasOwn(extras,key))settings[key]=extras[key];
  }
  for(const key of mediaSettings){
    const v=settings[key];
    if(v==null || !String(v).trim() || /^(undefined|null|disabled)$/i.test(String(v).trim()))settings[key]=defaults[key];
  }
  makeConfig(settings);
  return settings;
}

async function qr(){
  const data=await wechat(loginOrigin,"get_bot_qrcode?bot_type=3",{local_token_list:[]});
  if(!data.qrcode || !data.qrcode_img_content)fail("wx");
  return {id:crypto.randomUUID(),origin:loginOrigin,code:data.qrcode,until:Date.now()+8*minute,
    image:await QRCode.toDataURL(data.qrcode_img_content,{margin:3,width:248})};
}

async function poll(job,pin){
  if(!job || job.until<=Date.now())fail("expired");
  const query=new URLSearchParams({qrcode:job.code});
  if(pin){
    if(!/^\d{1,12}$/.test(pin))fail("pin");
    query.set("verify_code",pin);
  }
  let r;
  try{r=await wechat(job.origin,"get_qrcode_status?"+query,null,null,35000)}
  catch(e){if(e.name==="TimeoutError")return {stage:"wait"};fail("wx")}
  if(r.status==="confirmed"&&r.bot_token&&r.ilink_user_id){
    return {binding:{OWNER:r.ilink_user_id,WX_TOKEN:r.bot_token,
      WX_ORIGIN:trustedOrigin(r.baseurl||job.origin),BINDING_ID:crypto.randomUUID()}};
  }
  if(r.status==="scaned_but_redirect")job.origin=trustedOrigin("https://"+r.redirect_host);
  else if(r.status?.includes("need_verifycode"))return {stage:"pin"};
  else if(!["wait","scaned"].includes(r.status))fail("expired");
  return {stage:r.status==="wait"?"wait":"scanned"};
}

export class Runtime{
  constructor(root,plans,remote=false,code=root){
    this.checks=new FeatureChecks();
    this.remote=remote;
    this.plans=plans;
    this.dir=join(root,".alex-local");
    this.serial=Promise.resolve();
    this.pending=new Set();
    this.cloud=cloudControl(root,code);
    this.scanner=scanner();
  }
  saved(){
    const parent=info(this.dir);
    if(parent&&!parent.isDirectory())fail("storage");
    const dir=join(this.dir,"console");
    if(info(dir)&&!info(dir).isDirectory())fail("storage");
    return !!info(join(dir,"private.sqlite"));
  }
  open(persist,resume=false){
    const saved=this.saved();
    if(["target.json","wechat","qq"].some(f=>info(join(this.dir,f))))fail("other");
    if(saved&&!resume)fail("saved");
    if(resume&&!saved)fail("missing");
    if(persist)mkdirSync(this.dir,{recursive:true,mode:0o700});
    try{this.db=openStore(persist?privateFile(this.dir,!resume,"console"):undefined)}
    catch{fail("storage")}
    this.persist=persist;
  }
  exclusive(fn){
    const task=this.serial.then(fn);
    this.serial=task.catch(()=>{});
    return task;
  }
  track(promise){
    this.pending.add(promise);
    const done=()=>this.pending.delete(promise);
    promise.then(done,done);
    return promise;
  }
  async drain(){
    this.checks.clear();
    this.approval=null;
    this.running=false;
    clearTimeout(this.alarm);
    clearTimeout(this.tick);
    this.controller?.abort();
    await this.chat?.qq?.shutdown();
    while(this.pending.size)await Promise.allSettled([...this.pending]);
    await this.chat?.journal.queue;
  }
  async close(){
    this.settingsSession=null;
    this.job=null;
    this.scanner.cancel();
    this.cloud.clear();
    await this.cloud.tools.wait();
    await this.drain();
    this.db?.close();
    this.db=this.chat=this.values=null;
  }
  async start(values,run=true){
    const {model,wx,qq,instance}=values;
    const settings=values.settings=options(values.settings);
    if(!instance)fail("storage");
    if(!model?.MODEL||(!model.API_KEY&&!model.PLAN_ID)||modelEndpoint(model.API_BASE)!==model.API_BASE||
      (!wx&&!qq)||(wx&&(!wx.OWNER||!wx.WX_TOKEN||!wx.BINDING_ID||trustedOrigin(wx.WX_ORIGIN)!==wx.WX_ORIGIN))||
      (qq&&!qqConfig(JSON.stringify(qq))))fail("storage");
    const env={...makeConfig(settings).vars,...model,OWNER:instance,...wx,BINDING_ID:instance,ALEX_INSTANCE:instance,QQ_CONFIG:qq&&JSON.stringify(qq),MEDIA_SERVICES:JSON.stringify(values.services||{}),ALEX_HOST:"console",ALEX_HAS_WX:!!wx,ALEX_STORAGE:(this.remote?"自有服务器":"本机")+(this.persist?"的受限 SQLite 文件（未加密）":"内存（进程结束即清除）")};
    if(model.PLAN_ID){
      await this.plans.load();
      Object.assign(env,this.plans.bind(model),{TTS_MODEL:"disabled",IMAGE_MODEL:"disabled",AUDIO_MODEL:"",VISION_MODEL:"",ALEX_SPEAKING:values.services?.audio?env.ALEX_SPEAKING:"off"});
      env.PDF_MODEL="";
      if(this.persist&&this.plans.users.get(model.PLAN_ID)?.session)await this.plans.remember(model.PLAN_ID);
    }
    const controller=new AbortController();
    env.pollSignal=controller.signal;
    const chat=new EnglishChat({storage:this.db,waitUntil:p=>this.track(p)},env);
    if(!(await this.db.get("state"))){
      await this.db.put("state",{binding:instance,cursor:"",context:"",history:[],time:env.TIME,
        seen:[],lastDaily:"",retryAfter:0,failures:0,active:false,...firstRun(env)});
    }
    setupPages(chat);
    this.voiceEvents={};
    for(const channel of [chat,chat.qq?.chat].filter(Boolean)){
      channel.env.voiceEvent=stage=>{
        if(this.chat===chat)this.voiceEvents[channel===chat?"微信":"QQ"]={stage,at:Date.now()};
      };
      channel.approveDevice=async(state,code)=>{
        const request=this.approval;
        if(chat!==this.chat||!this.running||!request||request.until<=Date.now()||request.code!==code||request.ticket)return false;
        const access=channel===chat?undefined:await chat.profiles.qqAccess(this.db,state.owner);
        if(channel!==chat&&!access||channel===chat&&!wx)return false;
        const msg=await chat.profiles.issue(access);
        request.ticket=msg.match(/ALX1[a-f0-9]{48}/)?.[0];
        return !!request.ticket;
      };
    }
    if(this.persist)await this.db.put("connection",values);
    this.controller=controller;
    this.chat=chat;
    this.values=values;
    this.runId=crypto.randomUUID();
    this.running=run;
    this.fault=false;
    if(!run)return;
    if(this.persist)await this.db.delete("console:stopped");
    const schedule=(key,fn,delay)=>{
      const run=()=>{
        if(controller.signal.aborted)return;
        this.track(fn().catch(()=>{this.fault=true}).finally(()=>{
          if(!controller.signal.aborted)this[key]=setTimeout(run,delay());
        }));
      };
      run();
    };
    if(wx)schedule("alarm",()=>chat.alarm(),()=>Math.max(200,(this.db.next||Date.now()+3000)-Date.now()));
    schedule("tick",()=>chat.fetch(new Request("https://internal/tick")),()=>minute);
  }
  settingsConnection(){
    const link=this.settingsSession;
    if(!this.db&&link?.expires>Date.now()&&this.cloud.currentSettings(link.stamp))return link;
  }
  async status(){
    const base={saved:this.saved(),running:!!this.running,cloud:!!info(join(this.dir,"target.json"))};
    if(base.cloud)base.deployment=this.cloud.summary();
    if(!this.values)return base.cloud?{...base,choice:this.cloud.preferences()}:base;
    const {wx,qq,settings,model}=this.values;
    const chat=this.chat;
    return chat.run(async()=>{
      const paired=!!(await chat.qq?.load())?.owner;
      const shared=!!await chat.profiles?.qqAccess(this.db);
      const retry=wx&&(await this.db.get("state"))?.failures;
      return {...base,active:true,runId:this.runId,persist:this.persist,wx:!!wx,qq:!!qq,paired,shared:!!wx&&shared,settings,services:visibleServices(this.values.services),features:chat.env.features,
        retry:!!retry,ready:!!chat.qq?.ready,fault:this.fault,model:model.MODEL,base:model.API_BASE,
        ...(model.PLAN_ID?{plan:model.PLAN_ID,planState:this.plans.public().users.find(u=>u.id===model.PLAN_ID)}:{}),
        ...(!paired&&qq?{pair:qq.expires>Date.now()?qq.pairCode:null,expires:qq.expires}:{})};
    });
  }
  async stop(){
    if(this.persist)await this.db.put("console:stopped",true);
    await this.drain();
  }
  async resume(auto=false){
    this.open(true,true);
    try{
      const values=await this.db.get("connection");
      if(!values)fail("missing");
      const stopped=auto&&await this.db.get("console:stopped");
      await this.start(values,!stopped);
    }catch(e){await this.close();throw e}
  }
  async toggle(){
    if(!this.db)await this.resume();
    else if(this.running)await this.stop();
    else await this.start(this.values);
    return this.status();
  }
  async execute(data,provider,choices,trialModel){
    const op=data.op;
    const select=d=>d?.kind==="chatgpt"?this.plans.select(d):provider(d,true);
    const verify=model=>generate(model.PLAN_ID?this.plans.bind(model):model,[],"Hi");
    if(op==="status")return this.status();
    if(op==="probeFeature")return this.checks.run(data,this.values);
    if(op==="closeChecks"){
      if(this.checks.snapshot?.ticket===data.ticket)this.checks.clear();
      return {};
    }
    if(op==="diagnose")return this.exclusive(async()=>{
      if(data.scope==="cloud"){
        if(this.db||!info(join(this.dir,"target.json")))fail("missing");
        const cloud=await this.cloud.execute({op:"cloudInspect"});
        const vars=cloud.linked?cloud.vars:makeConfig(cloud.settings).vars;
        return {cloud:true,linked:cloud.linked,target:cloud.target,qq:cloud.qq,web:cloud.web??!!cloud.settings.profileOrigin,
          rows:inspectRoutes({...vars,MODEL:"已保存的模型"},cloud)};
      }
      const current=this.values;
      const home=data.scope==="home";
      const draft=data.scope==="draft"||home;
      if(home&&(current||this.saved()||info(join(this.dir,"target.json"))))fail("changed");
      if(!draft&&(data.scope!=="live"||!current))fail("missing");
      const channels=[];
      if(current){
        const status=await this.status();
        channels.push(channelFlags("微信",current.wx&&await this.db.get("state"),status),
          channelFlags("QQ",current.qq&&await this.chat.qq.load(),status));
        for(const channel of channels)channel.lastSpeech=this.voiceEvents?.[channel.name];
      }
      let model=current?.model;
      if(draft&&data.credentials){
        try{model=select(data.credentials)}catch(e){fail(e.reason||"probeFields")}
      }
      if(home&&data.trial)model=trialModel?.();
      if(!model)fail("probeFields");
      const extra=draft?services(data.services,current?.services):current.services;
      let settings=current?.settings;
      if(draft){
        try{settings=options(settings||(data.cloud===true?{workersAI:data.extras?.workersAI===true}:{}),data.extras)}
        catch{fail("checkFields")}
      }
      if(current&&draft&&data.credentials&&(model.API_BASE!==current.model.API_BASE||model.PLAN_ID!==current.model.PLAN_ID)){
        for(const key of mediaSettings)settings[key]=defaults[key];
      }
      // Rebuild only provider routing. No platform tokens, user preferences or chat context.
      const env={...makeConfig(settings).vars,...model,MEDIA_SERVICES:JSON.stringify(extra||{})};
      // Try the main model on the exact production endpoints without enabling any outputs.
      const candidates=[];
      if(!current&&draft&&!model.PLAN_ID&&data.tryMain===true){
        for(const [key,field] of [["speech","TTS_MODEL"],["image","IMAGE_MODEL"],["pdf","PDF_MODEL"]]){
          if(extra?.[key]||env[field]&&env[field]!=="disabled"||key==="pdf"&&settings.workersAI)continue;
          env[field]=model.MODEL;
          candidates.push(key);
        }
      }
      env.workersPreview=!!settings.workersAI;
      delete env.ALEX_NAME;delete env.ALEX_STYLE;delete env.ALEX_LEVEL;
      if(model.PLAN_ID)Object.assign(env,this.plans.bind(model),{TTS_MODEL:"disabled",IMAGE_MODEL:"disabled",AUDIO_MODEL:"",VISION_MODEL:"",PDF_MODEL:""});
      const check=this.checks.open(prepareMedia(env),current);
      if(home&&data.trial)this.checks.snapshot.trial=data.id;
      return {...check,channels,candidates,first:!current&&!home,plan:!!model.PLAN_ID,
        runId:this.runId,running:!!this.running,remote:this.remote};
    });
    if(op==="qqScan"&&data.consent===true){
      if(this.values?.qq)fail("exists");
      return this.scanner.start();
    }
    if(op==="qqScanPoll")return this.scanner.status(data.scanId);
    if(op==="qqScanCancel"){this.scanner.cancel();return {}}
    if(data.scanId&&["qq","cloudQQ"].includes(op))Object.assign(data,this.scanner.take(data.scanId));
    if(op==="poll"){
      const job=this.job;
      if(!job||data.job!==job.id||job.polling)fail("expired");
      job.polling=true;
      try{
        const result=await poll(job,data.pin);
        if(!result.binding)return result;
        return await this.exclusive(async()=>{
          if(this.job!==job||Date.now()>=job.until)fail("expired");
          this.job=null;
          if(job.cloud)return this.cloud.bind(result.binding);
          if(job.refresh){
            if(!this.values?.wx||result.binding.OWNER!==this.values.wx.OWNER)fail("wrongOwner");
            return this.replaceConnection({...this.values,wx:{...result.binding,BINDING_ID:this.values.wx.BINDING_ID}});
          }
          return this.attach(job.setup,{wx:result.binding});
        });
      }finally{job.polling=false}
    }
    return this.exclusive(async()=>{
      if(op==="deviceStart"&&this.running){
        if(!this.values.wx&&!await this.chat.profiles.qqAccess(this.db))fail("unpaired");
        const id=crypto.randomUUID(),code=randomBytes(5).toString("hex");
        this.approval={id,code,until:Date.now()+2*minute};
        return {id,code};
      }
      if(op==="devicePoll"||op==="deviceCancel"){
        const request=this.approval;
        if(!request||request.id!==data.request||request.until<=Date.now())fail("deviceExpired");
        if(request.ticket||op==="deviceCancel")this.approval=null;
        return op==="devicePoll"?{ticket:request.ticket}:{};
      }
      if(op==="refreshWX"&&this.values?.wx)return this.scan({refresh:true});
      if(op==="refreshQQ"&&this.values?.qq){
        if(data.appId!==this.values.qq.appId)fail("wrongOwner");
        const {appSecret}=await qqCredentials(data);
        return this.replaceConnection({...this.values,qq:{...this.values.qq,appSecret}});
      }
      if(op==="cancel"){if(data.job===this.job?.id){this.job=null;this.cloud.clear()}return {}}
      if(this.cloud.tools.busy&&["wx","qq","resume"].includes(op))fail("toolBusy");
      if(op==="resume"&&!this.db){
        await this.resume();
      }else if(op==="stop"&&this.running)await this.stop();
      else if(op==="start"&&this.values&&!this.running)await this.start(this.values);
      else if(op==="rotate"&&this.values?.qq){
        const run=this.running;
        await this.drain();
        if((await this.chat.qq.load()).owner){await this.start(this.values,run);fail("pair")}
        const qq={...this.values.qq,pairCode:randomBytes(12).toString("hex"),expires:Date.now()+30*minute};
        await this.start({...this.values,qq},run);
      }else if(op==="update"&&this.values){
        const settings=options({...this.values.settings,...choices(data.choice)},data.extras);
        const extra=services(data.services,this.values.services);
        const model=data.credentials?select(data.credentials):this.values.model;
        if(data.credentials){
          await verify(model);
          if(model.PLAN_ID!==this.values.model.PLAN_ID||model.API_BASE!==this.values.model.API_BASE){
            for(const key of [...mediaSettings,"speaking"])settings[key]=defaults[key];
          }
        }
        return this.replaceConnection({...this.values,settings,model,services:extra});
      }else if(op.startsWith("cloud")){
        if(this.db||this.saved()||["wechat","qq"].some(f=>info(join(this.dir,f))))fail("other");
        if(data.credentials?.kind==="chatgpt")fail("planCloud");
        if(op==="cloudQR"){
          await this.cloud.prepare(data,provider,choices);
          return this.scan({cloud:true});
        }
        return this.cloud.execute({...data,provider},qqCredentials);
      }else if(op==="wx"||op==="qq"){
        if(this.values?.[op])fail("exists");
        if(op==="wx"&&this.values?.qq&&!(await this.chat.qq.load()).owner)fail("unpaired");
        if(this.values&&data.join!==true)fail("consent");
        if(!this.values&&(this.saved()||["wechat","qq","target.json"].some(f=>info(join(this.dir,f)))))fail("other");
        const setup=this.values?null:{
          instance:crypto.randomUUID(),model:select(data.credentials),
          settings:options({...choices(data.choice),...Object.fromEntries(initialSettings.map(k=>[k,data.extras?.[k]===true]))},
            Object.fromEntries(mediaSettings.filter(k=>data.extras?.[k]!=null).map(k=>[k,data.extras[k]]))),
          services:services(data.services),persist:data.persist===true
        };
        if(setup?.settings.initialAudio&&setup.model.PLAN_ID&&!setup.services?.audio)fail("checkFields");
        if(setup)await verify(setup.model);
        if(op==="wx")return this.scan({setup});
        return this.attach(setup,{qq:{...await qqCredentials(data),single:true}});
      }else fail("invalid");
      return this.status();
    });
  }
  async replaceConnection(next){
    const previous=this.values,wasRunning=this.running;
    await this.drain();
    try{await this.start(next,wasRunning)}catch(e){await this.start(previous,wasRunning);throw e}
    return this.status();
  }
  async scan(fields){
    const job=this.job={...await qr(),...fields};
    const timeout=setTimeout(()=>{if(this.job===job)this.job=null},8*minute);
    timeout.unref();
    return {job:job.id,image:job.image};
  }
  async attach(setup,binding){
    if(!!this.values===!!setup)fail("changed");
    const run=!this.values||this.running;
    if(!this.db)this.open(setup.persist);
    await this.drain();
    await this.start({...this.values||setup,...binding},run);
    return this.status();
  }
}
