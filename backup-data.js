import { Archive, cleanText, digest, keyOf, validDate } from "./archive.js";
import { applyPreferences, preferences } from "./channels.js";
import { companionStatus, validChoices } from "./companion.js";
import { safeNote } from "./memory.js";
import { studyCard } from "./word-input.js";
import { beijingDate, containsProfileCode, validate } from "./profile.js";
import { Speaking } from "./speaking.js";
import { WordBook } from "./vocabulary.js";
import { Buffer } from "node:buffer";

export const check = ok => { if(!ok)throw new RangeError("Invalid backup"); };
const pick=(value,fields)=>Object.fromEntries(fields.split(" ").filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));
const num=n=>Number.isSafeInteger(n)&&n>=0;
const text=(value,max)=>typeof value==="string"&&value.length<=max;
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const day=d=>d==null||d===""||validDate(d);
const noteFields="id kind quote date origin link change asked mentions expires start end former";
const priorFields="quote date origin start end version";
const recentFields="platform at content role type turnId noteLinks recap quoted outreach publisher";
const archiveFields="enabled initialized images audio recall speakingPaused";
const channel=(raw,platform,env)=>({...preferences(raw,env.TIME,platform,"natural"),native:raw.nativeVoice??true});

export function counts(a){
  new WordBook(a);
  new Speaking(a);
  const sql=(q)=>a.exec(q,a.scope)[0];
  const chats=sql("SELECT count(*) chats,coalesce(sum(attachment),0) files,max(id) last FROM alex_archive WHERE scope=?");
  const words=sql("SELECT count(*) words,max(rowid) lastWord,sum(level) levels,sum(misses) misses,count(card) cards,max(served) lesson,max(graded) grade FROM alex_words WHERE scope=?");
  const speech=sql("SELECT count(*) speech,max(id) lastSpeech FROM alex_speaking WHERE scope=?");
  return {...chats,...words,...speech};
}

// Only the authorized view is portable. No raw state, grant, login, pending
// message, model credentials, cursor or platform-specific message identifiers.
// Only stable, verified platform identities travel across installations.
// A dual-channel backup always requires both original accounts.
export function backupOwners(chat,{peer}){
  const {OWNER,ALEX_INSTANCE,ALEX_HAS_WX}=chat.env;
  const app=peer?chat.qq.config.appId:null;
  const wx=ALEX_HAS_WX!==false;
  const result=[{owner:wx?digest(["alex-personal-v1",OWNER,peer?.owner,app]):
    digest(["alex-qq-v1",peer?.owner,app]),shared:!!peer}];
  if(chat.profiles.single){
    if(peer&&wx)result.push({owner:digest(["alex-personal-v1",OWNER,null,null]),shared:false},
      {owner:digest(["alex-qq-v1",peer.owner,app]),shared:true});
    if(ALEX_INSTANCE){
      const owner=digest(["instance",ALEX_INSTANCE]);
      result.push({owner,shared:!!peer});
      if(peer&&wx)result.push({owner,shared:false});
    }
  }
  return result;
}
export function acceptsOwner(chat,view,h){
  return backupOwners(chat,view).some(x=>x.owner===h.owner&&x.shared===h.shared);
}
export async function describe(chat,state,view,attachments){
  const {archive:a,peer}=view;
  const stats=counts(a), stored=await chat.storage.get("profile");
  const profile=stored?.binding===chat.profiles.binding ? pick(stored,"fields recentDate"):{fields:{}};
  const channels={WeChat:channel(state,"WeChat",chat.env)};
  if(peer)channels.QQ=channel(peer,"QQ",chat.env);
  const [{owner}]=backupOwners(chat,view);
  const book=new WordBook(a);
  const recent=state.history.map(m=>({...pick(m,recentFields),archiveKey:keyOf(m)}));
  const notes=state.notes.map(n=>({...pick(n,noteFields),past:n.past?.map(p=>pick(p,priorFields))}));
  const header={version:1,owner,shared:!!peer,created:Date.now(),attachments,profile,channels,
    companion:peer||chat.profiles.single?(await companionStatus(chat.storage,state,peer)).values:null,
    settings:pick(a.settings,archiveFields),memoryOff:!!state.memoryOff,learningOff:!!state.learningOff,
    paused:!!book.get("paused"),counts:{recent:recent.length,notes:notes.length,chats:stats.chats,
      files:attachments?stats.files:0,words:stats.words,speech:stats.speech}};
  const stamp=digest([a.scope,{...header,created:0},stats,notes,recent]);
  return {header,stamp,notes,recent};
}

function* partition(kind,rows){
  let page=[],bytes=0;
  for(const row of rows){
    const n=Buffer.byteLength(JSON.stringify(row))+1;
    check(n<=700000);
    if(bytes+n>700000){yield {kind,rows:page};page=[];bytes=0}
    page.push(row);bytes+=n;
  }
  if(page.length)yield {kind,rows:page};
}

export function* exportParts(a,snapshot,revision){
  const side=v=>v==="WeChat"||(snapshot.header.shared&&v==="QQ");
  validateHeader(snapshot.header,snapshot.header);
  yield {kind:"header",value:snapshot.header};
  yield* partition("notes",snapshot.notes.map(n=>note(n,side)));
  yield* partition("recent",snapshot.recent.map(m=>recentMessage(m,side)));
  for(const [kind,query] of [
    ["words","SELECT rowid AS idx,word,card,level,due,misses,served,graded FROM alex_words WHERE scope=? AND rowid>? ORDER BY rowid LIMIT 300"],
    ["speech","SELECT id AS idx,turn,platform,at,phrase,target,focus,result,tip,practice FROM alex_speaking WHERE scope=? AND id>? ORDER BY id LIMIT 200"],
    ["chats","SELECT id AS idx,msg,turn,at,platform,role,content,kind,legacy,status,quoted,clipped,links,recap,revision FROM alex_archive WHERE scope=? AND id>? ORDER BY id LIMIT 100"]
  ]){
    let cursor=0;
    while(true){
      const items=a.exec(query,a.scope,cursor);
      if(!items.length)break;
      cursor=items.at(-1).idx;
      yield* partition(kind,items.map(({idx,revision:rev,...row})=>kind==="chats"?{...row,current:rev===(revision||"")}:row));
    }
  }
  if(snapshot.header.attachments){
    let cursor=0;
    while(true){
      const rows=a.exec("SELECT id,msg FROM alex_archive WHERE scope=? AND attachment=1 AND id>? ORDER BY id LIMIT 25",a.scope,cursor);
      if(!rows.length)break;
      for(const {id,msg} of rows){
        const chunks=a.exec("SELECT seq,chunk FROM alex_media WHERE entry=? ORDER BY seq",id);
        check(chunks.length>0);
        for(let i=0;i<chunks.length;i+=4){
          yield {kind:"media",msg,seq:i,last:i+4>=chunks.length,chunks:chunks.slice(i,i+4).map(c=>c.chunk)};
        }
        cursor=id;
      }
    }
  }
}

export function validateHeader(h,expected){
  check(h?.version===1 && h.owner===expected.owner && h.shared===expected.shared && num(h.created) && h.created<8640000000000000-8*3600000);
  for(const k of Object.keys(expected.counts))check(num(h.counts?.[k]));
  check(h.counts.recent<=(h.shared?400:200) && h.counts.files<=h.counts.chats &&
    (h.attachments===true || (h.attachments===false && !h.counts.files)));
  const fields=validate(h.profile?.fields);
  check(fields && day(h.profile.recentDate) && (!fields.recent||validDate(h.profile.recentDate)));
  check([h.paused,h.learningOff,h.memoryOff].every(x=>typeof x==="boolean"));
  for(const field of archiveFields.split(" "))check(typeof h.settings?.[field]==="boolean" ||
      (field==="speakingPaused" && h.settings?.[field]===undefined));
  check(!(h.shared || h.companion!=null) || validChoices(h.companion));
  check(h.shared || expected.companion || !h.counts.speech);
  const channels={};
  for(const side of Object.keys(expected.channels)){
    applyPreferences({},h.channels?.[side],undefined,"natural");
    check(typeof h.channels[side].native==="boolean");
    channels[side]=pick(h.channels[side],Object.keys(expected.channels[side]).join(" "));
  }
  return {...pick(h,"version owner shared created attachments paused memoryOff learningOff"),
    counts:pick(h.counts,Object.keys(expected.counts).join(" ")),channels,companion:expected.companion?{...(h.companion??expected.companion),custom:[]}:null,
    profile:{fields,recentDate:h.profile.recentDate},settings:pick(h.settings,archiveFields)};
}

// Recreate the revision as it was on the backup date. Journal.open then
// retires stale paraphrases if recent plans expired before the restore.
export function targetRevision(h,revision){
  return !Object.keys(h.profile.fields).length ? "" : h.profile.fields.recent &&
    Date.parse(beijingDate(h.created))-Date.parse(h.profile.recentDate)>=14*86400000 ?
    Object.keys(h.profile.fields).length===1?"":revision+".past":revision;
}

function note(n,side,prior=false){
  check(text(n.quote,80)&&safeNote(n.quote)&&day(n.date)&&day(n.start)&&day(n.end)&&(!n.origin||side(n.origin)));
  if(prior){check(num(n.version));return pick(n,priorFields)}
  check(num(n.id)&&n.id && /^[a-z]{1,30}$/.test(n.kind)&&text(n.kind,30));
  check((!n.link||text(n.link,80))&&day(n.expires)&&(!n.mentions||num(n.mentions))&&
    (!n.change||["closed","correction"].includes(n.change))&&(!n.asked||n.asked===true)&&(!n.former||n.former===true));
  const item=pick(n,noteFields);
  if(n.past){check(Array.isArray(n.past));item.past=n.past.map(p=>note(p,side,true))}
  return item;
}

const validLinks=links=>Array.isArray(links)&&links.every(link=>text(link,80));
const message=(m,side)=>side(m.platform)&&["user","assistant"].includes(m.role)&&
  text(m.content,100000)&&!containsProfileCode({text:m.content})&&(m.at==null||(num(m.at)&&m.at<8640000000000000));

function recentMessage(r,side){
  // A scheduled vocabulary lesson may contain ordinary words such as "address".
  // Preserve the existing assistant context without adding it to the archive.
  check(message(r,side)&&(r.role==="assistant"||cleanText(r.content))&&hex(r.archiveKey)&&
    (!r.turnId||hex(r.turnId))&&(!r.noteLinks||validLinks(r.noteLinks)));
  check((!r.type||[1,2,3].includes(r.type))&&(!r.outreach||text(r.outreach,80))&&(!r.publisher||hex(r.publisher))&&
    [r.quoted,r.recap].every(v=>v==null||typeof v==="boolean"||v===0||v===1));
  return {...pick(r,recentFields),archiveKey:r.archiveKey};
}

function media(a,part,job){
  const {msg,seq,last,chunks}=part;
  check(hex(msg)&&num(seq)&&typeof last==="boolean"&&Array.isArray(chunks)&&chunks.length>0&&chunks.length<=4);
  const row=a.exec("SELECT id,attachment FROM alex_archive WHERE scope=? AND msg=?",a.scope,msg)[0];
  check(row&&!row.attachment&&seq===(job.file?.next||0)&&(!job.file||job.file.msg===msg));
  for(const chunk of chunks){
    check(text(chunk,131072)&&chunk.length&&(job.file?.next||0)<48);
    const number=job.file?.next||0;
    if(!number)check(/^data:(image\/(jpeg|png|webp)|audio\/(wav|mpeg|mp4|ogg));base64,/.test(chunk));
    check(/^[A-Za-z0-9+/]+=*$/.test(number?chunk:chunk.slice(chunk.indexOf(",")+1)));
    a.exec("INSERT INTO alex_media VALUES(?,?,?)",row.id,number,chunk);
    job.file={msg,next:number+1};
  }
  if(last){
    a.exec("UPDATE alex_archive SET attachment=1 WHERE id=? AND scope=?",row.id,a.scope);
    job.file=null;
  }
}

export function importPart(a,part,job){
  const side=v=>v==="WeChat"||(job.header.shared&&v==="QQ");
  const {kind,rows}=part;
  if(kind==="media")return media(a,part,job);
  check(!job.file&&Array.isArray(rows)&&rows.length&&["recent","notes","words","chats","speech"].includes(kind));
  for(const r of rows){
    if(kind==="notes"){
      check(job.notes.length<job.header.counts.notes);
      job.notes.push(note(r,side));
    }else if(kind==="recent"){
      check(job.recent.length<job.header.counts.recent);
      job.recent.push(recentMessage(r,side));
    }else if(kind==="words"){
      check(text(r.word,45)&&/^[a-z]{2,}(?:[-'][a-z]+)*$/.test(r.word)&&num(r.level)&&r.level<=6&&num(r.misses)&&validDate(r.due)&&day(r.served)&&day(r.graded));
      let card=null;
      if(r.card){
        const c=studyCard(r.word,JSON.parse(r.card));
        check(c);
        card=JSON.stringify(c);
      }
      a.exec("INSERT INTO alex_words(scope,word,card,level,due,misses,served,graded) VALUES(?,?,?,?,?,?,?,?)",
        a.scope,r.word,card,r.level,r.due,r.misses,r.served,r.graded);
    }else if(kind==="speech"){
      check(side(r.platform)&&hex(r.turn)&&num(r.at)&&[0,1].includes(r.practice)&&
        ["sound","stress","linking","rhythm","intonation"].includes(r.focus)&&["clear","practice"].includes(r.result)&&
        [r.phrase,r.target,r.tip].every(v=>text(v,240)&&cleanText(v)));
      a.exec("INSERT INTO alex_speaking(scope,turn,platform,at,phrase,target,focus,result,tip,practice) VALUES(?,?,?,?,?,?,?,?,?,?)",
        a.scope,r.turn,r.platform,r.at,r.phrase,r.target,r.focus,r.result,r.tip,r.practice);
    }else{
      check(message(r,side)&&cleanText(r.content)&&hex(r.turn)&&hex(r.msg)&&["image","voice","text"].includes(r.kind)&&
        ["received","submitted","unconfirmed","imported"].includes(r.status)&&typeof r.current==="boolean");
      check([r.quoted,r.legacy,r.recap,r.clipped].every(flag=>flag===0||flag===1));
      const noteLinks=JSON.parse(r.links);
      check(validLinks(noteLinks));
      a.settings.enabled=true;
      a.append([{...pick(r,"platform role at kind content status quoted recap clipped"),turnId:r.turn,archiveKey:r.msg,noteLinks}],
        r.current?job.profileRevision:"prior",!!r.legacy);
    }
  }
}

export function discard(storage,scope){
  const a=new Archive(storage,scope);
  counts(a);
  storage.transactionSync(()=>{
    for(const [table,col] of [["alex_terms","entry"],["alex_media","entry"]])
      a.exec("DELETE FROM "+table+" WHERE "+col+" IN (SELECT id FROM alex_archive WHERE scope=?)",scope);
    for(const table of ["alex_archive","alex_speaking","alex_speaking_session","alex_words","alex_study","alex_settings"])
      a.exec("DELETE FROM "+table+" WHERE scope=?",scope);
  });
}
