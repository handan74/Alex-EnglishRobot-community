import { createHash } from "node:crypto";
import {convertV4MiniflareOptions,Miniflare} from 'miniflare';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const dir=resolve(".wrangler/archive-bundle");
const script=readFileSync(resolve(dir,"worker.js"),"utf8");
const wasm=readdirSync(dir).filter(name=>name.endsWith(".wasm"));
const queries=[],out=[];
let line, id=0;
const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:"alex",
  modulesRoot:dir,modules:[{type:"ESModule",path:resolve(dir,"worker.js"),contents:script + `
  import { Buffer as TestBuffer } from "node:buffer";
  export class TestChat extends EnglishChat {
    async fetch(r) {
      if(r.url!=="https://internal/test")return super.fetch(r);
      const [side,text]=await r.json();
      if(side==="seed"){
        await this.storage.put('profile',{fields:{nickname:'Test'},binding:this.profiles.binding,qqBinding:this.profiles.qqBinding,revision:"seed"});
        await this.storage.put('state',{binding:'1',history:[],seen:[]});
      }else if(side==="voice"){
        this.downloadVoice=async()=>TestBuffer.from('RIFF0000WAVE'+'0'.repeat(100));
        await this.receive(await this.storage.get("state"));
      }else if(side==="extra"){
        const scope=this.profiles.binding+this.profiles.qqBinding;
        const at=Array.from({length:30},(_,i)=>slots(scope,beijingDate(Date.now()+(i+1)*86400000))).flat()[0];
        const qq=await this.storage.get(this.qq.key);
        const personal=await this.storage.get("profile");
        personal.fields.interests="Sports cars";
        await this.storage.put("profile",personal);
        qq.lastChatAt=at-7200000;
        await this.storage.put(this.qq.key,qq);
        await checkCompanion(this,at);
        await checkCompanion(this,at+15000);
      }else if(side==="legacyNotes"){
        const raw=await this.storage.get("state");
        raw.notes=Array.from({length:256},(_,i)=>({id:100+i,kind:"experience",date:"2026-11-11",quote:"old story "+i}));
        raw.nextNoteId=355;
        await this.storage.put("state",raw);
      }else if(side==="qq"){
        await this.qq.handle({author:{user_openid:'me'},id:crypto.randomUUID(),content:text});
      }else await this.receive(await this.storage.get("state"));
      const state = await this.storage.get("state");
      const q = await this.storage.get(this.qq.key);
      return Response.json({a:state.pages?.length,b:q?.pages?.length,an:state.notes?.length,bn:q?.notes?.length});
    }
  }`},...wasm.map(name=>({type:"CompiledWasm",path:resolve(dir,name)}))],
  compatibilityDate:"2026-06-01",compatibilityFlags:["nodejs_compat"],
  durableObjects:{CHAT:{className:"TestChat",useSQLite:true}},
  bindings:{PROFILE_ORIGIN:'https://alex.example.org',BINDING_ID:'1',OWNER:'wx',ALEX_MEMORY:'shared',ALEX_COMPANION:'on',ALEX_COMPANION_AI:'on',ALEX_SPEAKING:'on',ALEX_CHAT_MODE:'natural',
    API_BASE:'https://model.invalid',API_KEY:'dummy',MODEL:'chat',WX_ORIGIN:'https://ilinkai.weixin.qq.com',WX_TOKEN:'test',
    QQ_CONFIG:JSON.stringify({appId:"123456",appSecret:"dummy",owner:"me"})},
  outboundService:async req=>{
    const path=new URL(req.url).pathname;
    if(line==="singleExtra" && req.method==="GET"){
      const origin=new URL(req.url).origin;
      assert.equal(req.headers.get("authorization"),null);
      if(origin==="https://news.google.com")return new Response(null,{status:302,headers:{Location:"https://example.org/unused"}});
      assert.ok(["https://www.caranddriver.com","https://www.motor1.com","https://www.roadandtrack.com"].includes(origin));
      return new Response("<rss><item><title>A lightweight car worth seeing</title><description>The prototype has a removable roof.</description><link>"+origin+"/new/car</link><pubDate>"+new Date().toUTCString()+"</pubDate></item></rss>");
    }
    if(path==='/app/getAppAccessToken')return Response.json({access_token:"test",expires_in:3600});
    if(path.endsWith("/responses")){
      const body=await req.json();
      assert.match(body.instructions,/SPEAKING/);
      assert.equal(body.store,false);
      return Response.json({usage:{input_tokens:32,output_tokens:9,cost:0.001,currency:"USD"},output_text:'What a day!\n\nTry stressing the second syllable in today.\n[[SPEAKING]] {"phrase":"today","focus":"stress","result":"practice"}'});
    }
    if(path.endsWith('getupdates') && line==="voice-test")return Response.json({msgs:[{message_type:1,message_id:++id,from_user_id:'wx',context_token:'ctx',item_list:[{type:3,voice_item:{text:"I went swimming today.",media:{}}}]}]});
    if(path==='/v2/users/me/messages'){
      const body=await req.json();
      if(line==="singleExtra")assert.equal(body.msg_id,undefined);
      else assert.ok(body.msg_id);
      if(body.msg_type===2){
        assert.equal(body.msg_seq,2);
        assert.equal(body.content,undefined);
        assert.match(body.markdown.content,/^```text\nAX-(?:[A-Z2-9]{4}-){2}[A-Z2-9]{4}\n```$/);
        if(line==="/verify")return Response.json({code:403},{status:403});
        out.push(body.markdown.content);
      }else{
        assert.equal(body.msg_type,0);
        out.push(body.content);
      }
      return Response.json({id:"qq-"+body.msg_id+"-"+body.msg_seq});
    }
    if(path.endsWith('getupdates'))return Response.json({msgs:[{message_type:1,message_id:++id,from_user_id:'wx',context_token:'ctx',item_list:[{type:1,text_item:{text:line}}]}]});
    if(path.endsWith('sendmessage')){out.push((await req.json()).msg.item_list[0].text_item.text);return Response.json({ret:0,message_id:id+500});}
    if(path.endsWith('/chat/completions')){
      const {messages}=await req.json();
      queries.push(JSON.stringify(messages));
      if(line==="singleExtra"){
        const payload=JSON.parse(messages.at(-1).content);
        assert.equal(payload.stories.length,1);
        assert.ok(payload.allowed.includes("story"));
        assert.match(payload.stories[0].excerpt,/removable roof/);
        return Response.json({choices:[{message:{content:JSON.stringify({kind:"story",index:0,text:"That removable roof looks like fun."})}}]});
      }
      if(line==="/words today"){
        assert.deepEqual(JSON.parse(messages.at(-1).content),["tenacious","discreet","elusive"]);
        const cards=[
          {word:"tenacious",ipa:"təˈneɪʃəs",meaning:"Determined to keep trying",example:"Her tenacious spirit helped her."},
          {word:"discreet",ipa:"dɪˈskriːt",meaning:"Careful to avoid drawing attention",example:"Please be discreet about our surprise party."},
          {word:"elusive",ipa:"ɪˈluːsɪv",meaning:"Difficult to find",example:"The elusive fox disappeared into the woods."}
        ];
        return Response.json({choices:[{message:{content:JSON.stringify(cards)}}]});
      }
      return Response.json({choices:[{message:{content:line==='burst'?'Hello!\n\nReady?':'Sure.'}}]});
    }
    return new Response(null,{status:400});
  }
}]}));
try{
 const ns=await mf.getDurableObjectNamespace('CHAT','alex');
 const stub=ns.get(ns.idFromName('personal'));
 const send=async (side,text)=>{
   line=text;
   const res=await stub.fetch('https://internal/test',{method:'POST',body:JSON.stringify([side,text])});
   if(!res.ok)throw Error(await res.text());
   return res.json();
 };
 const post=async (path,body={},cookie="")=>stub.fetch("https://internal/"+path,{method:"POST",headers:{Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify(body)});
 await send('seed');
 await send('wx','I love capybaras.');
 await send('qq','I like wildflowers.');
 const beforeLogin=out.length;
 await send('qq','setting');
 assert.equal(out.length,beforeLogin+1);
 assert.doesNotMatch(out.at(-1),/AX-|backup|code/i);
 const link=new URL(out.at(-1).split("\n")[1]);
 assert.equal(link.origin+link.pathname,"https://alex.example.org/profile");
 assert.match(link.hash,/^#ALX1[a-f0-9]{48}$/);
 const res=await post("login",{ticket:link.hash.slice(1)});
 assert.equal(res.status,200);
 assert.equal((await post("login",{ticket:link.hash.slice(1)})).status,401);
 const cookie=res.headers.get("set-cookie").split(";")[0];
 const call=async (op,body={},status=200)=>{
   const r=await post("manage",{op,...body},cookie);
   const txt=await r.text();
   assert.equal(r.status,status,op+" "+txt.slice(0,180));
   return JSON.parse(txt);
 };
 assert.equal((await call("summary")).total,0);
 const {channels}=await call("channels");
 assert.equal(channels.QQ.values.morning,false);
 assert.equal(channels.QQ.values.speech,"auto");
 assert.equal(channels.WeChat.values.speech,"manual");
 const values={...channels.QQ.values,speech:"replies",evening:true,eveningTime:"20:45",voice:false};
 await call("channel",{platform:"QQ",revision:channels.QQ.revision,values});
 const updated=(await call("channels")).channels;
 assert.deepEqual(updated.QQ.values,values);
 assert.deepEqual(updated.WeChat,channels.WeChat);
 await send("wx","生词本：tenacious, discreet, elusive");
 assert.match(out.at(-1),/3 unique/);
 await send("wx","确认导入");
 assert.equal((await call("words")).total,3);
 await send("qq","/words list");
 assert.match(out.at(-1),/3 words/);
 await send("wx","/words today");
 assert.match(out.at(-1),/tenacious \/təˈneɪʃəs\//);
 await send("qq","复习生词");
 assert.match(out.at(-1),/The ____ fox/);
 await send("wx","复习答案：tenacious ? elusive");
 assert.match(out.at(-1),/revisit discreet/);
 const progress=(await call("words")).rows;
 assert.equal(progress.find(r=>r.word==="discreet").misses,1);
 assert.equal(progress.find(r=>r.word==="elusive").level,1);
 assert.equal((await call("wordRemove",{word:"tenacious"})).total,2);
 assert.equal((await call("enable")).total,4);
 await send("wx","A silver teapot.");
 await send("qq","Another nice morning");
 assert.equal((await call("summary")).total,8);
 const rows=(await call("list",{q:"TEAPOT"})).rows;
 assert.equal(rows.length,1);
 const target={target:"message",id:rows[0].id,linked:true};
 const preview=await call("preview",target);
 assert.equal(preview.archived,2);
 await call("remove",{...target,signature:preview.signature});
 assert.equal((await call("list")).rows.length,6);
 const request={format:"json",platform:"QQ"};
 await call("export",request,202);
 await send("qq","/verify");
 const pin=out.at(-1);
 assert.match(pin,/^AX-(?:[A-Z2-9]{4}-){2}[A-Z2-9]{4}$/);
 assert.match(out.at(-2),/export QQ/);
 const page=await call("export",{...request,code:pin});
 assert.equal(page.rows.length,4);
 await call("export",{...request,code:pin},409);
 await send("legacyNotes");
 await send("wx","I like pottery.");
 await send("qq","I no longer like pottery.");
 const notes=(await call("summary")).notes;
 assert.equal(notes.filter(n=>n.quote.startsWith("old story ")).length,256);
 const pottery=notes.find(n=>n.quote==="I no longer like pottery");
 assert.equal(pottery.past[0].origin,"WeChat");
 assert.equal(pottery.origin,"QQ");
 const pick={target:"note",id:pottery.id,linked:true};
 const change=await call("preview",pick);
 assert.equal(change.archived,4);
 await call("remove",{...pick,signature:change.signature});
 const remaining=(await call("summary")).notes;
 assert.equal(remaining.length,notes.length-1);
 assert.ok(!JSON.stringify(remaining).includes("pottery"));
 const preferences=await call("companion");
 assert.equal(preferences.values.QQ,true);
 assert.equal(preferences.values.smart,true);
 await call("setCompanion",{values:{...preferences.values,news:true,explore:false},revision:preferences.revision,resume:false});
 const beforeExtra=out.length,requests=queries.length;
 await send("extra","singleExtra");
 assert.equal(queries.length,requests+1);
 assert.equal(out.length,beforeExtra+1);
 assert.match(out.at(-1),/^That removable roof looks like fun\.\nA lightweight car worth seeing .+\nhttps:\/\/www\..+\/new\/car$/);
 assert.equal((await call("companion")).waiting,true);
 const entry=(await call("list")).rows.find(m=>m.content===out.at(-1).split("\nhttps:")[0]);
 assert.equal(entry.platform,"QQ");
 assert.equal(entry.role,"assistant");
 await send("voice","voice-test");
 assert.match(out.at(-1),/second syllable/);
 assert.doesNotMatch(out.at(-1),/SPEAKING/);
 const usage=await call("operations",{days:30});
 assert.equal(usage.services.listen.tokens,41);
 assert.equal(usage.services.cards.calls,1);
 assert.equal(usage.services.outreach.calls,1);
 assert.ok(usage.traffic.wx.send.calls && usage.traffic.qq.send.calls && usage.status.poll.ok);
 assert.deepEqual(usage.costs,[{currency:"USD",amount:0.001}]);
 assert.doesNotMatch(JSON.stringify(usage),/swimming|second syllable|fruit picking|AX-|ALX1|gateway_url/);
 console.log("Private operational summaries, delivery, usage and explicit cost OK");
 const speaking=await call("speaking");
 assert.equal(speaking.week,1);
 assert.equal(speaking.rows[0].phrase,"today");
 const selected={target:"message",id:(await call("list",{q:"swimming"})).rows[0].id};
 const linked=await call("preview",selected);
 assert.equal(linked.speaking,1);
 await call("remove",{...selected,signature:linked.signature});
 assert.equal((await call("speaking")).total,0);
 const verified=async(op,args)=>{
   await call(op,args,202);
   await send("qq","/verify");
   return call(op,{...args,code:out.at(-1)});
 };
 let pack=await verified("backup",{attachments:false});
 const parts=[];
 for(;!pack.done;pack=await call("backupNext",{id:pack.id,index:pack.index+1}))parts.push(pack.part);
 const sum=parts.reduce((hash,row)=>createHash("sha256").update(JSON.stringify([hash,row])).digest("hex"),"");
 const draft=await verified("restore",{header:parts[0].value,length:parts.length,sum});
 for(let i=1;i<parts.length;i++)await call("restorePart",{id:draft.id,index:i,part:parts[i]});
 await call("restoreFinish",{id:draft.id});
 assert.equal((await call("spaces")).space,"original");
 await verified("switchSpace",{id:draft.id});
 await call("summary",{},401);
 await send("qq","/setting");
 const newLink=new URL(out.at(-1).split("\n")[1]);
 const again=await post("login",{ticket:newLink.hash.slice(1)});
 const restored=async op=>(await post("manage",{op},again.headers.get("set-cookie").split(";")[0])).json();
 assert.equal((await restored("spaces")).space,draft.id);
 assert.equal((await restored("operations")).services.listen.tokens,41);
 assert.equal((await restored("words")).rows.find(r=>r.word==="discreet").misses,1);
 assert.equal((await restored("summary")).notes.length,remaining.length);
 assert.equal((await restored("companion")).values.explore,false);
 console.log("Backup download, inactive restore, switch, paged notes and vocabulary progress OK");
 console.log("SQLite import, QQ sign-in, shared word practice, companion delivery, paged memory migration, search, deletion, speaking history and QQ-verified export OK");
} finally {await mf.dispose()}
