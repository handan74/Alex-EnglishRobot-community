import { Archive, digest } from "./archive.js";
import { backupOwners, acceptsOwner, check, counts, describe, discard, exportParts, importPart, targetRevision, validateHeader } from "./backup-data.js";
import { spaceKey, splitNotes, writeNotes, writePages } from "./journal.js";
import { applyPreferences } from "./channels.js";
import { result } from "./profile.js";
import { WordBook } from "./vocabulary.js";

const minute=60000, draftKey="backup:incomplete";
const activeId=state=>state.space||"original";
const scopeFor=(base,id)=>id==="original"?base:base+":"+id;
const privateKeys=("history pages nextMessage notes notePages nextNoteId profileRevision memoryOff learningOff "+
  "morningTime time paused morningOff eveningOff voiceOff visionOff stickersOff speechMode naturalSpeech nativeVoice "+
  "lastChatMedia lastReaction archiveWarning taskBooks dailyRetry space spaceBase").split(" ");
const privateState=raw=>Object.fromEntries(privateKeys.filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
const roles=view=>view.peer?[["WeChat",view.key],["QQ",view.peerKey]]:[["WeChat",view.key]];
const sessionId=cookies=>digest(cookies.match(/__Host-alex=([a-f0-9]{64})/)?.[1]||"");
const info=h=>({created:h.created,counts:h.counts,shared:h.shared,attachments:h.attachments,
  profile:Object.keys(h.profile.fields).length,memoryOff:h.memoryOff,learningOff:h.learningOff,settings:h.settings,
  channels:h.channels,paused:h.paused,companion:h.companion});
const fail=()=>result(409);
const baseScope=(chat,state)=>chat.profiles.binding+(state.shared&&!chat.profiles.single?chat.profiles.qqBinding:"");
const catalog=base=>"spaces:"+base;
const slot=(base,id,side)=>catalog(base)+":"+id+":"+side;
const slotInfo=(base,id)=>slot(base,id,"meta");

// Only unfinished SQL rows live outside the current workspace during upload.
// There is no route to select them until all parts and counts agree.
export async function expireDraft(chat,force=false){
  if(chat.exporting?.until<=Date.now())delete chat.exporting;
  const draft=await chat.storage.get(draftKey);
  if(!draft||(!force&&draft.until>Date.now()))return;
  discard(chat.storage,draft.scope);
  await chat.storage.delete(draftKey);
  delete chat.restoring;
}

async function registerSpace(chat,view,job){
  const {header:h,base,id}=job;
  check(!job.file && job.recent.length===h.counts.recent && job.notes.length===h.counts.notes);
  check(new Set(job.notes.map(n=>n.id)).size===job.notes.length);
  const a=new Archive(chat.storage,job.scope);
  const totals=counts(a);
  for(const key of ["chats","files","words","speech"])check(totals[key]===h.counts[key]);
  const notes=splitNotes({notes:job.notes,platform:"WeChat"});
  a.set(h.settings);
  if(h.paused)new WordBook(a).put("paused",true);
  const meta={profile:{...h.profile,revision:job.revision},companion:h.companion,info:info(h)};
  await chat.storage.transaction(async tx=>{
    const draft=await tx.get(draftKey);
    check(draft?.scope===job.scope && draft.until>Date.now());
    const spaces=await tx.get(catalog(base))||[];
    check(!spaces.some(s=>s.id===id));
    for(const [side,key] of roles(view)){
      const raw={space:id,spaceBase:base,memoryOff:h.memoryOff,learningOff:h.learningOff,
        nativeVoice:h.channels[side].native,profileRevision:job.profileRevision||undefined,
        nextNoteId:job.notes.reduce((max,n)=>Math.max(max,n.id),0)};
      applyPreferences(raw,h.channels[side],undefined,"natural");
      const messages=job.recent.filter(m=>m.platform===side);
      check(messages.length<=200 && (!raw.memoryOff||!messages.length));
      await writePages(tx,spaceKey(key,raw),raw,messages,[]);
      await writeNotes(tx,spaceKey(key,raw),raw,notes[side]);
      await tx.put(slot(base,id,side),raw);
    }
    await tx.put(slotInfo(base,id),meta);
    await tx.put(catalog(base),[...spaces,{id,...meta.info}]);
    await tx.delete(draftKey);
  });
  delete chat.restoring;
}

// The transport stays live. Only the pointers to personal pages and the
// selected preferences change. Never rewind cursors or daily delivery guards.
async function activate(chat,state,view,base,spaces,target,current){
  const from=activeId(state),to=target.id;
  const saved={id:from,...info(current.header)};
  const companionKey="companion:"+state.scope;
  await chat.storage.transaction(async tx=>{
    const meta=await tx.get(slotInfo(base,to));
    check(meta && from!==to);
    const profile=await tx.get("profile")||{binding:chat.profiles.binding,fields:{},revision:""};
    check(profile.binding===chat.profiles.binding);
    const old={profile:{fields:profile.fields,revision:profile.revision,recentDate:profile.recentDate},
      companion:current.header.companion,info:info(current.header)};
    for(const [side,key] of roles(view)){
      const raw=await tx.get(key), loaded=await tx.get(slot(base,to,side));
      check(raw && !raw.pending && loaded && activeId(raw)===from && activeId(loaded)===to);
      await tx.put(slot(base,from,side),privateState(raw));
      for(const k of [...privateKeys,"deletion","wordImportUntil"])delete raw[k];
      Object.assign(raw,loaded);
      await tx.put(key,raw);
      await tx.delete(slot(base,to,side));
    }
    await tx.put(slotInfo(base,from),old);
    await tx.delete(slotInfo(base,to));
    await tx.put("profile",{...profile,recentDate:undefined,...meta.profile});
    if(view.peer||chat.profiles.single){
      const companion=await tx.get(companionKey)||{};
      await tx.put(companionKey,{...companion,values:meta.companion});
    }
    await tx.put(catalog(base),[saved,...spaces.filter(s=>s.id!==to)]);
    await tx.delete("archive:export");
    await tx.delete("profile:auth");
    await tx.delete("profile:desktop");
    await tx.put("profile:device-request",{issued:Date.now()+15000});
  });
  delete chat.exporting;
}

async function removeInactive(chat,view,base,spaces,target){
  const id=target.id;
  check(id!=="original");
  const scope=scopeFor(base,id);
  // Unpublish the space and retain a cleanup marker if SQL cleanup is interrupted.
  await expireDraft(chat,true);
  await chat.storage.transaction(async tx=>{
    for(const [side,key] of roles(view)){
      const raw=await tx.get(slot(base,id,side));
      check(raw?.space===id && (await tx.get(key))?.space!==id);
      for(const page of raw.pages||[])await tx.delete("history:"+spaceKey(key,raw)+":"+page);
      for(const page of raw.notePages||[])await tx.delete("notes:"+spaceKey(key,raw)+":"+page);
      await tx.delete(slot(base,id,side));
    }
    await tx.delete(slotInfo(base,id));
    await tx.put(catalog(base),spaces.filter(s=>s.id!==id));
    await tx.put(draftKey,{scope,until:0});
  });
  await expireDraft(chat);
}

export async function backup(chat,state,view,body,cookies){
  const base=baseScope(chat,state),session=sessionId(cookies),space=activeId(state);
  const {op}=body, a=view.archive;
  const authorize=async(action,label)=>{
    const status=await chat.profiles.authorize(cookies,["backup-v1",session,base,space,action],label,body.code);
    if(status!==200)return result(status,{verify:status===202});
  };
  if((state.spaceBase && state.spaceBase!==base) || (view.peer?.spaceBase && view.peer.spaceBase!==base) ||
      (view.peer&&activeId(view.peer)!==space))return result(412);
  const spaces=await chat.storage.get(catalog(base))||[];
  if(chat.profiles.single && state.shared && spaces.some(s=>!s.shared)){
    const current=await describe(chat,state,view,true);
    await chat.storage.transaction(async tx=>{
      for(const s of spaces.filter(s=>!s.shared)){
        const original=await tx.get(slot(base,s.id,"WeChat"));
        const meta=await tx.get(slotInfo(base,s.id));
        check(original && meta && !await tx.get(slot(base,s.id,"QQ")));
        const settings={...s.channels.WeChat,native:true};
        const empty={space:original.space,spaceBase:original.spaceBase,history:[],notes:[],pages:[],notePages:[],
          nextNoteId:original.nextNoteId,memoryOff:original.memoryOff,learningOff:original.learningOff};
        applyPreferences(empty,settings,undefined,"natural");
        await tx.put(slot(base,s.id,"QQ"),empty);
        s.channels.QQ=settings;
        s.shared=true;
        s.companion??=current.header.companion;
        meta.companion=s.companion;
        await tx.put(slotInfo(base,s.id),meta);
      }
      await tx.put(catalog(base),spaces);
    });
  }
  if(op==="spaces"){
    await expireDraft(chat);
    const current=await describe(chat,state,view,true);
    return result(200,{space,spaces,current:{...info(current.header),single:!!chat.profiles.single,accepted:backupOwners(chat,view)},owner:current.header.owner});
  }
  if(op==="backup"||op==="backupNext"){
    let job=chat.exporting;
    if(op==="backup"){
      check(typeof body.attachments==="boolean");
      const res=await authorize(["download",body.attachments],"download a personal backup"+(body.attachments?" including saved media":" without media"));
      if(res)return res;
      const snap=await describe(chat,state,view,body.attachments);
      job=chat.exporting={session,base,space,id:crypto.randomUUID(),index:0,until:Date.now()+20*minute,
        stamp:snap.stamp,attachments:body.attachments,parts:exportParts(a,snap,state.profileRevision)};
    }else if(!job || job.session!==session || job.base!==base || job.space!==space || job.until<=Date.now() ||
        job.id!==body.id || job.index!==body.index)return fail();
    if(op==="backupNext" && (await describe(chat,state,view,job.attachments)).stamp!==job.stamp){
      delete chat.exporting;
      return fail();
    }
    const {value,done}=job.parts.next();
    if(done)delete chat.exporting;
    return result(200,{id:job.id,index:job.index++,part:value,done});
  }
  if(op==="restore"){
    const current=await describe(chat,state,view,true);
    if(!body.header || !acceptsOwner(chat,view,body.header))return fail();
    const extend=chat.profiles.single && state.shared && body.header.shared===false;
    if(!extend && body.header.shared!==state.shared)return fail();
    const expected={...current.header,owner:body.header.owner};
    const header=validateHeader(body.header,extend?{...expected,shared:false,channels:{WeChat:expected.channels.WeChat}}:expected);
    if(extend){
      header.channels.QQ={...header.channels.WeChat,native:true};
      header.shared=true;
      header.companion??=current.header.companion;
    }
    check(typeof body.sum==="string"&&/^[a-f0-9]{64}$/.test(body.sum)&&Number.isSafeInteger(body.length)&&body.length>=1);
    const res=await authorize(["restore",digest(header),body.sum,body.length],"restore a backup to a NEW inactive space ("+header.counts.chats+" chats)");
    if(res)return res;
    await expireDraft(chat,true);
    const id=crypto.randomUUID(),scope=scopeFor(base,id),revision=crypto.randomUUID(),until=Date.now()+20*minute;
    check(!spaces.some(s=>s.id===id)&&id!==space);
    const target=new Archive(chat.storage,scope);
    const empty=counts(target);
    check(!empty.chats&&!empty.words&&!empty.speech);
    await chat.storage.put(draftKey,{scope,until});
    chat.restoring={id,session,base,space,scope,until,revision,header,notes:[],recent:[],index:1,
      profileRevision:targetRevision(header,revision),sum:digest(["",{kind:"header",value:body.header}]),expected:body.sum,length:body.length};
    return result(200,{id});
  }
  if(op==="restorePart"||op==="restoreFinish"||op==="restoreCancel"){
    const job=chat.restoring;
    if(!job||job.session!==session||job.space!==space||job.base!==base||job.id!==body.id||job.until<=Date.now())return fail();
    try{
      if(op==="restoreCancel")await expireDraft(chat,true);
      else if(op==="restoreFinish"){
        check(job.length===job.index&&job.expected===job.sum);
        await registerSpace(chat,view,job);
      }else{
        check(body.index===job.index&&job.index<job.length);
        const target=new Archive(chat.storage,job.scope);
        chat.storage.transactionSync(()=>importPart(target,body.part,job));
        job.sum=digest([job.sum,body.part]);
        job.index++;
      }
      return result(200,{done:true});
    }catch{
      await expireDraft(chat,true);
      return result(400);
    }
  }
  if(op==="switchSpace"||op==="dropSpace"){
    const target=spaces.find(s=>s.id===body.id);
    if(!target||target.id===space||op==="dropSpace"&&target.id==="original")return fail();
    if(state.pending||view.peer?.pending)return fail();
    const current=await describe(chat,state,view,true);
    const label=op==="switchSpace"?"switch to another personal space":"permanently delete an inactive restored space";
    const res=await authorize([op,target,current.stamp],label+" ("+target.counts.chats+" chats)");
    if(res)return res;
    if(op==="switchSpace"){
      await expireDraft(chat,true);
      await activate(chat,state,view,base,spaces,target,current);
    }
    else await removeInactive(chat,view,base,spaces,target);
    return result(200,{done:true},op==="switchSpace"?"":undefined);
  }
  throw new RangeError();
}
