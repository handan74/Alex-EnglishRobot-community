// Console only. Never use a conversation, profile or platform uploader as a probe.
import {crc32,deflateSync} from "node:zlib";
import {hear} from "./voice-api.js";
import {routeMedia} from "./services.js";
import {complete} from "./worker.js";
import {aura,flux,createMedia,imageMime} from "./media.js";
import {voiceNote} from "./voice-note.js";
import {audioUrl,wav} from "./voice.js";

const models={chat:"MODEL",speech:"TTS_MODEL",image:"IMAGE_MODEL",vision:"VISION_MODEL",audio:"AUDIO_MODEL",pdf:"PDF_MODEL"};
const reject=reason=>{throw Object.assign(Error("Feature check unavailable"),{reason})};

export function inspectRoutes(env,cloud){
  return Object.entries(models).map(([key,field])=>{
    if(cloud?.independent.includes(key))return {key,mode:"unknown"};
    const service=env.services?.[key];
    let model=env[field]||(["audio","vision"].includes(key)?env.MODEL:"");
    let defaultModel=false;
    // Only a verified deployment can supply implicit Workers AI media routes.
    // New installations explicitly disable optional media, even with AI bound for PDF.
    if(cloud?.linked&&(key==="speech"||key==="image")){
      if(cloud.hiddenModels?.includes(field)||cloud.hiddenModels?.includes("MEDIA_SERVICES"))
        return {key,mode:"unknown"};
      if(model==="disabled")return {key,mode:"disabled"};
      if(!model&&cloud.settings.workersAI){
        model=key==="speech"?aura:flux;
        defaultModel=true;
      }
      if(model.startsWith("@cf/")&&!cloud.settings.workersAI)return {key,mode:"missing"};
    }
    const builtin=(!model&&key==="pdf"&&(cloud?.settings.workersAI||env.workersPreview))||
      key==="speech"&&model===aura||key==="image"&&model===flux;
    if(!builtin&&["speech","image"].includes(key)&&model?.startsWith("@cf/"))return {key,mode:"unsupported"};
    if(!builtin&&(!model||model==="disabled"||key==="audio"&&env.features?.audio===false))
      return {key,mode:"missing"};
    const host=builtin?"Workers AI":service?new URL(service.API_BASE).host:cloud?"云端聊天服务":
      env.planRequest?"ChatGPT":new URL(env.API_BASE).host;
    return {key,mode:cloud||builtin?"remote":"test",host,model:builtin&&key==="pdf"?"":model,defaultModel,
      reusesMain:!cloud&&!service&&!env[field]&&["audio","vision"].includes(key),
      independent:!!service,voice:key==="speech"?env.TTS_VOICE||"默认音色":undefined};
  });
}

export function channelFlags(name,channel,status){
  const paired=name==="微信"?status.wx:status.paired;
  if(!paired)return {name,mode:name==="QQ"&&status.qq?"pair":"missing"};
  const mode=!status.running?"stopped":name==="微信"?status.retry?"retry":"polling":status.ready?"online":"connecting";
  if(!channel)return {name,mode};
  return {name,mode,speech:channel.speechMode||"manual",note:name==="QQ"&&channel.nativeVoice!==false,vision:!channel.visionOff,audio:!channel.voiceOff,memory:!channel.memoryOff,
    learning:!channel.memoryOff&&!channel.learningOff,stickers:!channel.stickersOff,
    morning:!channel.paused&&!channel.morningOff,evening:!channel.paused&&!channel.eveningOff};
}

function blueSquare(){
  function chunk(name,data){
    const body=Buffer.concat([Buffer.from(name),data]);
    const out=Buffer.alloc(body.length+8);
    out.writeUInt32BE(data.length);body.copy(out,4);
    out.writeUInt32BE(crc32(body),out.length-4);
    return out;
  }
  const header=Buffer.alloc(13);
  header.writeUInt32BE(128);header.writeUInt32BE(128,4);header[8]=8;header[9]=2;
  const row=Buffer.concat([Buffer.from([0]),Buffer.alloc(384,Buffer.from([0,0,255]))]);
  return "data:image/png;base64,"+Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",header),chunk("IDAT",deflateSync(Buffer.concat(Array(128).fill(row)))),chunk("IEND",Buffer.alloc(0))]).toString("base64");
}

function testTones(){
  const samples=Buffer.alloc(32000);
  for(const start of [1200,9200])for(let i=0;i<4800;i++)
    samples.writeInt16LE(Math.round(14000*Math.sin(2*Math.PI*660*i/16000)),2*(start+i));
  return audioUrl(wav(samples));
}

function wordSheet(){
  const stream="BT /F1 22 Tf 60 700 Td (orchard) Tj ET\n";
  const parts=["/Type /Catalog /Pages 2 0 R","/Type /Pages /Kids [3 0 R] /Count 1",
    "/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R",
    "/Type /Font /Subtype /Type1 /BaseFont /Helvetica","/Length "+stream.length+" >>\nstream\n"+stream+"endstream"];
  let body="%PDF-1.4\n",xref="xref\n0 6\n0000000000 65535 f \n";
  for(const [i,part] of parts.entries()){
    xref+=String(body.length).padStart(10,"0")+" 00000 n \n";
    body+=(i+1)+" 0 obj\n<< "+part+(i===4?"":" >>")+"\nendobj\n";
  }
  return new Blob([body,xref,"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+body.length+"\n%%EOF\n"],{type:"application/pdf"});
}

async function sample(env,key){
  if(key==="speech"){
    const bytes=await createMedia(env,"Good morning!",true);
    let note;
    try{note=await voiceNote(bytes)}catch{throw Object.assign(Error("Speech conversion failed"),{reason:"speechEncoding"})}
    return {duration:note.duration,...(bytes.length<=512*1024?{sample:bytes.toString("base64")}:{})};
  }
  if(key==="image"){
    const bytes=await createMedia(env,"A single red apple on a white background",false);
    const format=imageMime(bytes).slice(6).toUpperCase();
    if(bytes.length<32||
      format==="PNG"&&(bytes.toString("ascii",12,16)!=="IHDR"||
        bytes.toString("ascii",bytes.length-8,bytes.length-4)!=="IEND")||
      format==="JPEG"&&bytes.readUInt16BE(bytes.length-2)!==0xffd9||
      format==="WEBP"&&bytes.readUInt32LE(4)+8!==bytes.length)throw Error("Incomplete image");
    return {format};
  }
  if(key==="pdf"){
    const [result]=await env.AI.toMarkdown([{blob:wordSheet()}]);
    return {match:/\borchard\b/i.test(result?.data)};
  }
  if(key==="vision"){
    const answer=await complete(env,[],"What color fills the image? Reply with one English color word.",null,null,{},blueSquare());
    return {match:/^blue[.!]?$/i.test(answer.trim())};
  }
  if(key==="audio"){
    const answer=await hear(routeMedia(env,"audio"),[{role:"system",content:"Count the beeps in the audio."}],
      await testTones(),"How many beeps? Reply with just a number.");
    return {match:/^(2|two)( (beeps|tones))?[.!]?$/i.test(answer.trim())};
  }
  await complete(env,[],"Hi");
  return {};
}

// Only one short-lived snapshot. Configuration changes invalidate old test buttons.
export class FeatureChecks{
  clear(){
    clearTimeout(this.timer);
    this.snapshot=null;
  }
  open(env,values){
    if(this.busy)reject("checkBusy");
    this.clear();
    const rows=inspectRoutes(env);
    const ticket=crypto.randomUUID();
    this.snapshot={ticket,env,values,rows,until:Date.now()+300000};
    this.timer=setTimeout(()=>this.clear(),300000);
    this.timer.unref();
    return {ticket,rows};
  }
  async run({key,ticket,consent},values){
    const test=this.snapshot;
    if(this.busy)reject("checkBusy");
    if(!test||test.ticket!==ticket||test.values!==values||Date.now()>=test.until)reject("checkExpired");
    if(consent!==true||!test.rows.some(r=>r.key===key&&r.mode==="test"))reject("probeConsent");
    this.busy=true;
    const start=performance.now();
    try{
      const result=await sample(test.env,key);
      return {...result,mode:result.match===false?"uncertain":"passed",ms:Math.max(1,Math.round(performance.now()-start))};
    }catch(e){
      const status=[400,401,403,404,413,429].includes(e.status)?e.status:e.status>=500?500:0;
      const issue=e.reason==="speechEncoding"?"speechEncoding":e.name==="TimeoutError"?"timeout":e.message==="fetch failed"?"network":
        ["planAuth","planExpired","planScope","planLimit","planRate","planCapability","planDenied"].includes(e.reason)?e.reason:"format";
      return {mode:"failed",status,issue};
    }finally{this.busy=false}
  }
}
