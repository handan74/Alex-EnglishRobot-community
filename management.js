import { beijingDate, containsProfileCode, result } from "./profile.js";
import { canLearn, saveNote, safeNote, pinNote } from "./memory.js";
import { relatedMessages, relatedPending } from "./forget.js";
import { cancelStale } from "./journal.js";
import { digest, keyOf, prepareImport } from "./archive.js";
import { preferences, applyPreferences } from "./channels.js";
import { companionStatus, updateCompanion, validChoices } from "./companion.js";
import { backup } from "./backup.js";
import { WordBook } from "./vocabulary.js";
import { Speaking } from "./speaking.js";
import { readPDF, readList, photoList } from "./word-input.js";
import { Buffer } from "node:buffer";
import { imageMime } from "./media.js";

const publicNote=({id,quote,kind,date,origin,expires,start,end,change,past,former})=>({
  id,quote,kind,date,origin,expires,start,end,change,former,
  past:past?.map(({quote,date,origin})=>({quote,date,origin}))
});
const summary=(state,archive,env)=>({
  companion:(state.shared||state.single) && env.ALEX_COMPANION==="on",
  speaking:(state.shared||state.single) && env.ALEX_SPEAKING==="on",
  features:env.features, single:!!env.ALEX_INSTANCE || !!state.single, qqOnly:env.ALEX_HAS_WX===false, shared:state.shared && env.ALEX_HAS_WX!==false, memoryOff:state.memoryOff, learningOff:!!state.learningOff,
  notes:state.notes.map(publicNote), recent:state.history.length, settings:archive.settings,
  total:archive.exec("SELECT count(*) n FROM alex_archive WHERE scope=?",archive.scope)[0].n,
  warning:!!state.archiveWarning
});

function plan(state,a,body) {
  const {target,id,linked=true}=body;
  if(typeof linked!=="boolean"||!["note","message","range","recent","all"].includes(target))throw new RangeError();
  const chosen=new Set(),notes=new Set(),ids=new Set(),relatedTurns=new Set();
  const remember=m=>{
    chosen.add(m.msg||keyOf(m));
    if(m.msg)ids.add(m.id);
    if(m.turn||m.turnId)relatedTurns.add(m.turn||m.turnId);
  };
  const project=m=>({...m,noteLinks:JSON.parse(m.links),at:m.at||undefined});
  const fetch=(clause,...args)=>a.exec("SELECT id,msg,platform,turn,role,at,content,links FROM alex_archive WHERE scope=? AND "+clause+" ORDER BY id",a.scope,...args).map(project);
  if(target==="note"){
    const note=state.notes.find(n=>n.id===id);
    if(!note)throw new RangeError();
    notes.add(note);
    if(linked){
      for(const m of relatedMessages(state.history,note))remember(m);
      // Only fetch turns containing a possible match. Legacy punctuation and case
      // are checked again by the same matcher as the recent history.
      const candidates=fetch(`turn IN (SELECT turn FROM alex_archive WHERE scope=? AND
        (instr(lower(content),lower(?))>0 OR instr(links,?)>0))`,a.scope,note.quote.trim().replace(/[.!。！]+$/u,""),note.link||"missing");
      for(const m of relatedMessages(candidates,note))remember(m);
    }
  } else if(target==="message"||target==="range"){
    let selection;
    if(target==="message"){
      if(!Number.isSafeInteger(id))throw new RangeError();
      selection=fetch("id=?",id);
    }else{
      if(!body.start||!body.end)throw new RangeError();
      const f=a.filter({start:body.start,end:body.end,platform:body.platform});
      selection=fetch(f.where,...f.args);
    }
    if(!selection.length&&target==="message")throw new RangeError();
    selection.forEach(remember);
    if(target==="range")for(const m of state.history){
      const day=m.at&&beijingDate(m.at);
      if(day&&day>=body.start&&day<=body.end&&(!body.platform||body.platform===m.platform)){remember(m);selection.push(m)}
    }
    if(linked){
      const turns=selection.filter(m=>m.role==="user"&&m.turn).map(m=>m.turn);
      if(turns.length)fetch("role='assistant' AND turn IN (SELECT value FROM json_each(?))",JSON.stringify(turns)).forEach(remember);
      for(const note of state.notes){
        if(selection.some(m=>note.link&&m.noteLinks?.includes(note.link)) ||
          (!note.link&&relatedMessages(selection.filter(m=>m.role==="user"),note).size))notes.add(note);
      }
    }

  }else{
    state.history.forEach(remember);
    if(target==="all")state.notes.forEach(n=>notes.add(n));
  }
  if(target==="note"&&chosen.size){
    for(const m of a.exec("SELECT id FROM alex_archive WHERE scope=? AND msg IN (SELECT value FROM json_each(?))",a.scope,JSON.stringify([...chosen])))ids.add(m.id);
  }
  const all=target==="all";
  const speaking=new Speaking(a);
  const selection=speaking.selection(body,relatedTurns);
  const growth=speaking.stats(selection);
  if(target==="range" && !chosen.size && !growth?.n)throw new RangeError();
  const stats=all?a.exec("SELECT count(*) n,max(id) last FROM alex_archive WHERE scope=?",a.scope)[0]:null;
  const recent=state.history.filter(m=>chosen.has(keyOf(m))).length;
  const preview={archived:stats?.n??ids.size,recent,notes:[...notes].map(publicNote),
    examples:all||!ids.size?[]:a.exec("SELECT substr(content,1,160) text FROM alex_archive WHERE scope=? AND id IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 6",a.scope,JSON.stringify([...ids])),
    speaking:growth?.n||0,
    signature:digest([a.scope,target,id,linked,body.start,body.end,body.platform,[...chosen],[...ids],[...notes],stats,growth])};
  return {preview,all,chosen,notes,ids,speaking,selection};
}

async function remove(chat,state,view,body,cookies){
  const a=view.archive;
  const {preview,all,chosen,notes,ids,speaking,selection}=plan(state,a,body);
  if(body.op==="preview")return result(200,preview);
  if(preview.signature!==body.signature)return result(409);
  if(["all","recent","range"].includes(body.target)){
    const label=all?"clear all chats, notes and speaking history":body.target==="recent"?"clear recent chat context":
      "delete chats and linked speaking records from "+body.start+" to "+body.end+" ("+(body.platform||"both chats")+")";
    const status=await chat.profiles.authorize(cookies,preview.signature,label,body.code);
    if(status!==200)return result(status,{verify:status===202});
  }
  state.notes=state.notes.filter(n=>!notes.has(n));
  state.history=state.history.filter(m=>!chosen.has(keyOf(m)));
  for(const raw of [state,view.peer]){
    if(!raw?.pending)continue;
    if(all||body.target==="recent"||(preview.speaking && (raw.pending.reply?.speaking||raw.pending.reply?.demo))||[...notes].some(n=>relatedPending(raw.pending,n)))cancelStale(raw);
  }
  await chat.journal.save(state,()=>{
    if(all || preview.speaking)speaking.remove(selection);
    if(!all&&!ids.size)return;
    const clause=all?"scope=?":"scope=? AND id IN (SELECT value FROM json_each(?))";
    const args=all?[a.scope]:[a.scope,JSON.stringify([...ids])];
    a.exec("DELETE FROM alex_media WHERE entry IN (SELECT id FROM alex_archive WHERE "+clause+")",...args);
    a.exec("DELETE FROM alex_terms WHERE entry IN (SELECT id FROM alex_archive WHERE "+clause+")",...args);
    a.exec("DELETE FROM alex_archive WHERE "+clause,...args);
  });
  return result(200,{done:true});
}

async function exportPage(chat,a,body,cookies){
  const {start="",end="",platform="",format,after=0}=body;
  if(!["json","md"].includes(format)||!Number.isSafeInteger(after)||after<0)throw new RangeError();
  const filter={start,end,platform,attachments:body.attachments===true};
  const {where,args}=a.filter(filter);
  const key=digest([a.scope,filter,format,cookies.match(/__Host-alex=([a-f0-9]+)/)?.[1]]);
  const storage=chat.storage;
  let ticket=await storage.get("archive:export");
  if(!after){
    const status=await chat.profiles.authorize(cookies,key,"export "+(platform||"all chats")+" ("+(start||"beginning")+" to "+(end||"latest")+", "+format+(filter.attachments?", including media":"")+")",body.code);
    if(status!==200)return result(status,{verify:status===202});
    const max=a.exec("SELECT max(id) last FROM alex_archive WHERE "+where,...args)[0].last||0;
    ticket={key,max,expires:Date.now()+300000};
  }else if(!ticket||ticket.key!==key||ticket.after!==after||ticket.expires<=Date.now())return result(403);
  const limit=filter.attachments?1:100;
  const rows=a.exec("SELECT id,at,day,platform,role,content,kind,legacy,status,quoted,attachment,clipped FROM alex_archive WHERE "+where+
    " AND id>? AND id<=? ORDER BY id LIMIT ?",...args,after,ticket.max,limit+1);
  if(rows.length>limit){
    rows.pop();ticket.after=rows.at(-1).id;
    await storage.put("archive:export",ticket);
  }else{delete ticket.after;await storage.delete("archive:export")}
  if(filter.attachments&&rows[0]?.attachment)rows[0].file=a.attachment(rows[0].id);
  return result(200,{rows,after:ticket.after});
}

export async function manage(chat,body,cookies) {
  const auth=await chat.profiles.authorize(cookies);
  if(auth!==200)return result(auth);
  if(body.op==="operations"){
    try{
      if(!chat.operations)return result(503);
      const shared=!!await chat.profiles.qqAccess(chat.storage);
      const report=chat.operations.snapshot(shared,body.days??1);
      if(chat.env.ALEX_HAS_WX===false)report.qqOnly=true;
      if(typeof chat.env.MODEL==="string" && /^[a-z0-9_@.:/+ -]{1,160}$/i.test(chat.env.MODEL))report.model=chat.env.MODEL;
      if(shared)report.connected=!!chat.qq?.ready;
      return result(200,report);
    }catch(error){return result(error instanceof RangeError?400:503)}
  }
  const state=await chat.storage.get("state");
  if(!state||state.binding!==chat.env.BINDING_ID||!chat.journal)return result(409);
  await chat.journal.open(state,"WeChat");
  if(chat.profiles.single)state.single=true;
  const view=chat.journal.views.get(state),a=view.archive;
  if(!a)return result(503);
  try{
    switch(body.op){
      case "spaces":case "backup":case "backupNext":case "restore":
      case "restorePart":case "restoreFinish":case "restoreCancel":case "switchSpace":case "dropSpace":
        return await backup(chat,state,view,body,cookies);
      case "speaking":
      case "speakingPause":
      case "speakingDelete":
      case "speakingClear": {
        if((!view.peer&&!chat.profiles.single) || chat.env.ALEX_SPEAKING!=="on")return result(403);
        const book=new Speaking(a);
        if(body.op==="speaking")return result(200,book.list(body.page));
        let selection;
        if(body.op==="speakingPause"){
          if(typeof body.value!=="boolean")return result(400);
        }else if(body.op==="speakingDelete"){
          if(!Number.isSafeInteger(body.id))return result(400);
          selection={where:"id=?",args:[body.id]};
          if(!book.stats(selection).n)return result(409);
        }else{
          selection={where:"1",args:[]};
          const status=await chat.profiles.authorize(cookies,["clearSpeaking",a.scope,book.stats(selection)],"clear your speaking history and practice results",body.code);
          if(status!==200)return result(status,{verify:status===202});
        }
        for(const raw of [state,view.peer]){
          if(raw?.pending?.reply?.speaking||raw?.pending?.reply?.demo)cancelStale(raw);
        }
        await chat.journal.save(state,()=>{
          if(selection)book.remove(selection);
          else {book.reset();a.set({speakingPaused:body.value})}
        });
        return result(200,{done:true});
      }
      case "companion":
      case "setCompanion": {
        if((!view.peer&&!chat.profiles.single) || chat.env.ALEX_COMPANION!=="on")return result(403);
        const status=await companionStatus(chat.storage,state,view.peer,Date.now(),chat.env.ALEX_COMPANION_AI==="on");
        if(body.op==="companion")return result(200,status);
        if(body.revision!==status.revision)return result(409);
        if(!validChoices(body.values) || (!status.ai && body.values.smart) || typeof body.resume!=="boolean")return result(400);
        await updateCompanion(chat,state,view.peer,body.values,body.resume);
        return result(200,{saved:true});
      }
      case "words":
      case "wordFile":
      case "wordAdd":
      case "wordPause":
      case "wordRemove":
      case "wordClear": {
        const book=new WordBook(a);
        book.clean();
        if(body.op==="wordPause"){
          if(typeof body.value!=="boolean")return result(400);
          book.put("paused",body.value);
        }
        if(body.op==="wordRemove")book.remove(body.word);
        if(body.op==="wordClear"){
          const revision=digest(book.sql("SELECT word FROM alex_words WHERE scope=? ORDER BY word"));
          const status=await chat.profiles.authorize(cookies,["clearWords",a.scope,revision],"clear your private word book and practice progress",body.code);
          if(status!==200)return result(status,{verify:status===202});
          a.storage.transactionSync(()=>book.clear());
        }
        if(body.op==="wordFile"||body.op==="wordAdd"){
          if(state.memoryOff)return result(409);
          if(body.op==="wordFile"){
            if(typeof body.file!=="string"||!/^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,/.test(body.file))return result(400);
            const bytes=Buffer.from(body.file.split(",")[1],"base64");
            if(bytes.length>4194304)return result(413);
            try{
              const pdf=body.file.startsWith("data:application/pdf;");
              if(pdf ? !chat.env.AI?.toMarkdown : state.visionOff)return result(422,{reason:pdf?"pdf-disabled":"vision-disabled"});
              if(!pdf&&!body.file.startsWith("data:"+imageMime(bytes)+";"))return result(400);
              const words=pdf?await readPDF(chat.env,{},async()=>bytes):await photoList(chat.env,body.file);
              return result(200,{words});
            }catch(error){
              if(error.message==="private-list")return result(422,{reason:"private-list"});
              if(error.message==="invalid-pdf")return result(422,{reason:"invalid-pdf"});
              return result(422,{reason:body.file.startsWith("data:application/pdf;")?"pdf-conversion":"image-conversion"});
            }
          }
          if(typeof body.text!=="string"||containsProfileCode(body)||!canLearn(body.text))return result(400);
          const words=readList(body.text);
          if(!words.length)return result(400);
          return result(200,{added:book.add(words,beijingDate())});
        }
        return result(200,book.stats(body.page));
      }
      case "channels":
      case "channel": {
        const channels = {};
        for (const platform of view.peer ? ["WeChat","QQ"] : ["WeChat"]) {
          if(platform==="WeChat"&&chat.env.ALEX_HAS_WX===false)continue;
          const raw = platform === "QQ" ? view.peer : state;
          const initialTime = platform === "WeChat" ? chat.env.TIME : undefined;
          const values = preferences(raw, initialTime,platform,chat.env.ALEX_CHAT_MODE);
          if(platform==="QQ")values.native=raw.nativeVoice??true;
          if(chat.env.features?.audio===false)values.voice=false;
          if(chat.env.features?.speech===false)values.speech="manual";
          const next=[];
          const now=Date.now(),date=beijingDate(now);
          for(const [slot,previous] of [["morning",raw.lastMorning],["evening",raw.lastDaily]]){
            if(!values[slot])continue;
            let at=Date.parse(date+"T"+values[slot+"Time"]+":00+08:00");
            if(previous===date||at+600000<=now)at+=86400000;
            next.push(at);
          }
          channels[platform] = { values, active:!!raw.active, next:next.length?Math.min(...next):null, revision:digest([a.scope,platform,values]) };
        }
        if (body.op === "channels") return result(200, {channels});
        const {platform,revision,values} = body;
        if (platform !== "WeChat" && platform !== "QQ") return result(400);
        if (!channels[platform]) return result(403);
        if((values?.voice&&chat.env.features?.audio===false)||(chat.env.features?.speech===false&&
          (values?.speech!=="manual"||body.secondary&&body.secondary.speech!=="manual")))return result(422);
        if (revision !== channels[platform].revision) return result(409);
        // Write only the chosen transport. Never persist the combined history view.
        const key = platform === "QQ" ? view.peerKey : view.key;
        const raw = await chat.storage.get(key);
        applyPreferences(raw, values, platform === "WeChat" ? chat.env.TIME : undefined,chat.env.ALEX_CHAT_MODE);
        if(platform==="QQ"&&values.native!==undefined){
          if(typeof values.native!=="boolean")return result(400);
          raw.nativeVoice=values.native;
        }
        await chat.storage.transaction(async tx=>{
          await tx.put(key,raw);
          if(chat.profiles.single && view.peer) {
            const other=key===view.key?view.peerKey:view.key;
            const copy=await tx.get(other);
            const otherSide=platform==="QQ"?"WeChat":"QQ";
            const pref=preferences(copy,chat.env.TIME,otherSide,chat.env.ALEX_CHAT_MODE);
            const secondary=body.secondary;
            if(secondary && (!channels[otherSide]||secondary.revision!==channels[otherSide].revision))throw new RangeError();
            applyPreferences(copy,{...values,speech:secondary?.speech??pref.speech},chat.env.TIME,chat.env.ALEX_CHAT_MODE);
            if(otherSide==="QQ"&&secondary?.native!==undefined){
              if(typeof secondary.native!=="boolean")throw new RangeError();
              copy.nativeVoice=secondary.native;
            }
            await tx.put(other,copy);
          }
        });
        return result(200, {done:true});
      }
      case "summary":return result(200,summary(state,a,chat.env));
      case "list":return result(200,a.list(body));
      case "attachment":return result(200,{file:a.attachment(body.id)});
      case "calendar":return result(200,a.calendar(body));
      case "enable":
        if(state.memoryOff)return result(409);
        if(!a.settings.initialized && state.history.some(m=>!m.at)){
          state.history=prepareImport(state.history);
          await chat.journal.save(state);
        }
        a.enable(state);
        break;
      case "setting":{
        if(typeof body.value!=="boolean")return result(400);
        if(body.key==="learning"||body.key==="memory"){
          if(body.key==="memory"&&!body.value){
            const status=await chat.profiles.authorize(cookies,["pause",a.scope],"pause memory and clear recent chats",body.code);
            if(status!==200)return result(status,{verify:status===202});
          }
          state[body.key==="learning"?"learningOff":"memoryOff"]=!body.value;
          if(body.key==="memory"&&state.memoryOff){
            state.history=[];
            cancelStale(state);if(view.peer)cancelStale(view.peer);
          }
          await chat.journal.save(state,()=>{
            if(!body.value)new Speaking(a).reset();
          });
        }else if(["enabled","recall","images","audio"].includes(body.key)&&a.settings.initialized)a.set({[body.key]:body.value});
        else return result(400);
        break;
      }
      case "note":{
        const text=typeof body.text==="string"&&body.text.trim();
        if(!text||!safeNote(text)||!canLearn(text)||containsProfileCode({text})||state.memoryOff)return result(400);
        if(body.id){
          const note=state.notes.find(n=>n.id===body.id);
          if(!note||note.quote!==body.old)return result(409);
          if(note.former)return result(409);
          pinNote(note,text,beijingDate());
        }else{
          saveNote(state,{quote:text,kind:"manual",date:beijingDate()});
        }
        await chat.journal.save(state);
        break;
      }
      case "preview":case "remove":return await remove(chat,state,view,body,cookies);
      case "export":return await exportPage(chat,a,body,cookies);
      default:return result(400);
    }
    return result(200,summary(state,a,chat.env));
  }catch(error){
    if(error instanceof RangeError)return result(400);
    console.warn("Private archive operation failed");
    return result(503);
  }
}
