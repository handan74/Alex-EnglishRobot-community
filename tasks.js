import { digest, cleanText } from "./archive.js";
import { hasNonLatinText } from "./language.js";
import { preferred } from "./companion.js";
import { WordBook } from "./vocabulary.js";
import { record } from "./dialogue.js";
import { research } from "./research.js";

const minute=60000,day=1440*minute,grace=30*minute;
const date=at=>new Date(at+8*3600000).toISOString().slice(0,10);
const stamp=at=>new Date(at+8*3600000).toISOString().slice(0,16).replace("T"," ");
const names={words:"Morning words",review:"Evening review"};
const help="No changes made. Try “Remind me tomorrow at 08:00 to read”, “Remind me every Monday at 19:00 to run” or “Send me my words every morning at 8 and quiz me every evening at 9”. Use Beijing time. Say “show my tasks” to check.";
const controls="Say “move task 1 to 18:30” or “cancel task 1” with your task number.";
const labels=new Map(Object.entries({喝水:"Drink water",开会:"Join the meeting",看书:"Read",读书:"Read",运动:"Exercise",跑步:"Go for a run",吃饭:"Eat",睡觉:"Go to bed",起床:"Get up",上课:"Go to class",背单词:"Study vocabulary",复习单词:"Review vocabulary",学英语:"Study English",练口语:"Practice speaking English"}));

// The authenticated WeChat state (also present for a single QQ installation)
// is the canonical record. Journal.save commits it with the reply checkpoint.
// Never carry tasks into a different data space or revoked sharing scope.
export function context(chat,state){
  const view=chat.journal?.views.get(state);
  const home=chat.platform==="QQ"?view?.peer:state;
  if(!home?.binding||!view)return {};
  const key=digest([chat.journal?.profiles?.binding||home.binding,state.scope||"WeChat",home.space||"original"]);
  return {home,key,archive:view?.archive,book:home.taskBooks?.[key]};
}

export function next(plan,now){
  if(plan.inMinutes)return now+plan.inMinutes*minute;
  const offset=({tomorrow:1,明天:1,后天:2})[plan.day]||0;
  const target=plan.day?.startsWith("20")?plan.day:date(now+offset*day);
  let at=Date.parse(target+"T"+plan.time+":00+08:00");
  if(!Number.isFinite(at)||date(at)!==target)return;
  if(plan.repeat===7)at+=((plan.weekday-new Date(target).getUTCDay()+7)%7)*day;
  if(at<=now&&plan.repeat)at+=plan.repeat*day;
  return at>now?at:undefined;
}
function describe(job){
  const repeat=job.repeat===1?"daily":job.repeat===7?"weekly":"once";
  return "#"+job.id+" "+(names[job.kind]||job.label)+" · "+repeat+
    (job.next?" · next "+stamp(job.next):" · finished")+
    (job.result?"\nLast: "+stamp(job.at)+" · "+job.result:"")+
    (job.retry?" · retry "+stamp(job.retry):"");
}
function list(book,page=1){
  const jobs=book.jobs, pages=Math.max(1,Math.ceil(jobs.length/4));
  if(!jobs.length)return "No separate tasks. Check-ins are listed in /status. "+help;
  if(page<1||page>pages)return "Choose a page from 1 to "+pages+", like “show my tasks page 1”.";
  const rows=jobs.slice((page-1)*4,page*4);
  return ["Your tasks · Beijing time",...rows.map(describe),page<pages?"Say “show my tasks page "+(page+1)+"” for more.":controls].join("\n");
}
function status(archive,state){
  if(!archive)return "Word book unavailable. Check /setting.";
  if(state.memoryOff)return "Memory is off. Check /setting.";
  const words=new WordBook(archive);
  const {total,due,paused}=words.stats();
  if(paused)return "Word practice is paused in /setting.";
  if(!total)return "Your word book is empty. Say “word list” to import a list.";
  const today=date(Date.now()),delivered=words.today(today);
  if(delivered.length)return delivered.length+" sent today, "+delivered.filter(r=>r.graded!==today).length+" left to review.";
  return (due?due+" due now.":"Nothing due right now.")+" No words delivered today. Reviews use today's words only.";
}
export function customStudy(chat,state,kind){
  return !!context(chat,state).book?.managed?.[kind];
}
export async function taskCommand(chat,state,request,input,translate){
  if(chat.env.ALEX_HOST==="preview"||chat.env.ALEX_HOST==="node")return "Tasks need the full bot. Send the instruction in your connected private chat.";
  if(request.op==="clarify")return help;
  if(input.noStore||input.clipped||input.fullText||!cleanText(input.text||""))return "I can't use that private or shortened message for a task. No changes made.";
  const ctx=context(chat,state);
  if(!ctx.home)return "I can't access your task list here. Check the private chat connection. No changes made.";
  const now=Date.now();
  const book=structuredClone(ctx.book||{jobs:[],managed:{},serial:0});
  if(request.op==="list"){
    const active=Object.keys(book.managed).map(k=>k==="words"?"morning":"evening");
    const policy=active.length?"Separate study slots: "+active.join(", ")+". Removing a task stops its slot.":"Words follow enabled check-ins by default.";
    let info;
    try{info=status(ctx.archive,state)}catch{info="Word book unavailable."}
    return list(book,request.page)+"\n"+policy+" "+info;
  }
  const changed=[];
  let note="";
  if(request.op==="study"){
    if(!ctx.archive||state.memoryOff)return status(ctx.archive,state)+" No tasks added.";
    note=status(ctx.archive,state);
    for(const slot of request.slots){
      let job=book.jobs.find(j=>j.kind===slot.kind);
      if(!job){
        job={id:++book.serial,kind:slot.kind};
        book.jobs.push(job);
      }
      book.managed[slot.kind]=true;
      if(job.time!==slot.time){
        Object.assign(job,slot,{next:next(slot,now)});
        delete job.retry;
        delete job.attempts;
      }
      changed.push(job);
    }
  }else if(request.op==="research"){
    const {plan,topic}=request,at=next(plan,now);
    if(!at)return help;
    const same=book.jobs.find(j=>j.next&&j.kind===topic.kind&&j.query.toLowerCase()===topic.query.toLowerCase()&&j.focus===topic.focus);
    if(same)return "Already scheduled · Beijing time\n"+describe(same);
    const job={...topic,id:++book.serial,label:(topic.kind==="watch"?"Watch ":"Briefing on ")+topic.focus+(topic.hosted?" (provider web search)":""),
      time:plan.time,weekday:plan.weekday,repeat:plan.repeat,next:at};
    if(job.kind==="watch"||topic.immediate){
      let start;
      try{start=await research(chat.env,job,now,{initial:true})}
      catch{return "I couldn't verify the initial search. Nothing scheduled. Please try again later."}
      Object.assign(job,start.changes);
      note=start.text|| (job.kind==="watch"?"I'll only send new developments.":"No relevant results yet.");
      if(start.partial&&!start.text)note+=" News search unavailable. Only public feeds were checked.";
    }
    book.jobs.push(job);
    changed.push(job);
  }else if(request.op==="add"){
    const {plan}=request, at=next(plan,now);
    if(!at)return help;
    let label=request.label;
    if(!cleanText(label)||/^[\/#]|[\p{Cc}<>]/u.test(label))return help;
    if(hasNonLatinText(label)){
      label=labels.get(label)||await translate(label);
      if(!label||hasNonLatinText(label)||!cleanText(label)||label.length>120||!/[a-z]/i.test(label)||/[\p{Cc}<>\/]/u.test(label))
        return "I couldn't get a short English reminder. Try “Remind me tomorrow at 08:00 to read”. Nothing scheduled.";
    }
    const same=book.jobs.find(j=>j.next===at&&j.repeat===plan.repeat&&j.label?.toLowerCase()===label.toLowerCase());
    if(same)return "Already scheduled · Beijing time\n"+describe(same);
    const job={id:++book.serial,kind:"reminder",label,time:stamp(at).slice(11),weekday:plan.weekday,repeat:plan.repeat,next:at};
    book.jobs.push(job);
    changed.push(job);
  }else{
    const job=book.jobs.find(j=>j.id===request.id);
    if(!job)return "I couldn't find that task. Say “show my tasks” to check its number.";
    if(request.op==="cancel"){
      book.jobs=book.jobs.filter(j=>j!==job);
      note="Removed #"+job.id+". Your other tasks and check-ins are unchanged.";
    }else if(request.op==="move"){
      const plan={repeat:job.repeat,weekday:job.weekday,day:job.next?date(job.next):undefined,...request.plan};
      if(names[job.kind]&&(plan.repeat!==1||(job.kind==="words")!==(plan.time<"12:00")))return help;
      if(job.kind==="watch"&&!plan.repeat)return help;
      const at=next(plan,now);
      if(!at||(!job.next&&!request.plan.day&&plan.repeat===0))return help;
      Object.assign(job,{repeat:plan.repeat,weekday:plan.weekday,time:plan.time,next:at});
      delete job.retry;
      delete job.attempts;
      changed.push(job);
    }else return help;
  }
  // Leave space for pending delivery and transport fields in the same KV value.
  const books={...ctx.home.taskBooks,[ctx.key]:book};
  const reserve=Object.values(books).flatMap(b=>b.jobs).filter(j=>j.query).length*2400;
  if(request.op!=="cancel"&&new TextEncoder().encode(JSON.stringify(books,(k,v)=>k==="seen"||k==="previous"?undefined:v)).length+reserve>32768)
    return "Your task list is full. Remove an old entry with /task cancel and its number first.";
  (ctx.home.taskBooks??={})[ctx.key]=book;
  state.lastChatAt=now;
  if(!changed.length)return note;
  return ["Scheduled · Beijing time",...changed.map(describe),note,"Say “show my tasks” to check or change the schedule."].filter(Boolean).join("\n");
}

const due=(job,now)=>job.next&&job.next<=now&&(!job.retry||job.retry<=now);
function finish(job,now,result){
  job.at=now;
  job.result=result;
  delete job.retry;
  delete job.attempts;
  if(!job.repeat)job.next=0;
  else job.next+=(1+Math.floor((now-job.next)/(job.repeat*day)))*job.repeat*day;
}
async function execute(channel,state,job,archive,now){
  if(now-job.next>=grace){
    finish(job,now,"missed the 30-minute delivery window");
    return channel.save(state);
  }
  let text="A quick reminder: "+job.label,words,lesson;
  const today=date(now);
  let changes,conversation;
  if(job.kind==="watch"||job.kind==="brief"){
    let result;
    try{result=await research(channel.env,job,now)}
    catch{
      const attempts=(job.attempts||0)+1;
      const retry=now+(attempts===1?2:5)*minute;
      if(!job.hosted&&attempts<3&&retry<job.next+grace)Object.assign(job,{attempts,retry,at:now,result:"research unavailable"});
      else finish(job,now,"research unavailable");
      return channel.save(state);
    }
    changes=result.changes;
    conversation=result.conversation;
    if(!result.text&&job.kind==="watch"){
      Object.assign(job,changes);
      finish(job,now,result.partial?"partial coverage, news search unavailable":"no new developments");
      return channel.save(state);
    }
    text=job.focus+" · "+date(now)+"\n"+(result.text||(result.partial?"News search was unavailable. No updates verified from public feeds.":"No new developments in the sources I checked."));
  }else if(job.kind!=="reminder"){
    let reason;
    try{
      if(!archive||state.memoryOff)reason=status(archive,state);
      else{
        words=new WordBook(archive);
        words.clean();
        const {paused,total}=words.stats();
        if(paused||!total)reason=status(archive,state);
        else if(job.kind==="words"&&words.today(today).length)reason="today's words were already delivered";
        else{
          lesson=await words.lesson(today,channel.env,job.kind==="review");
          if(lesson)text=lesson.text;
          else reason=job.kind==="words"?"nothing due":words.today(today).length?"already reviewed":"no words delivered today";
        }
      }
    }catch{reason="word book unavailable";}
    if(reason){
      finish(job,now,reason);
      return channel.save(state);
    }
  }
  // Reserve before contacting either platform. A timeout or interrupted
  // checkpoint must never cause another copy of an uncertain delivery.
  const at=job.next,attempts=(job.attempts||0)+1;
  const original=changes&&{seen:job.seen,previous:job.previous};
  if(changes)Object.assign(job,changes);
  finish(job,now,"delivery unconfirmed");
  await channel.save(state);
  let id;
  try{
    id=await channel.send(state,text,"task-"+job.id+"-"+at);
  }catch(error){
    if(error?.rejected===true){
      job.result="rejected by "+channel.platform;
      const retry=now+(attempts===1?1:3)*minute;
      if(attempts<3&&retry<at+grace)Object.assign(job,original,{next:at,retry,attempts});
      await channel.save(state);
    }
    return;
  }
  job.result="accepted by "+channel.platform;
  if(conversation&&!state.memoryOff)channel.storeArchive(state,record(state,[{role:"assistant",...conversation,id}],now));
  if(lesson){
    try{words.delivered(today,lesson)}catch{job.result+="; study progress unconfirmed"}
    channel.storeArchive(state,record(state,[{role:"assistant",content:text,id}],now));
  }
  await channel.save(state);
}

// Called once per minute through the same queue as both inbound channels.
// Resolve the owner, current space and destination again on every tick.
export async function checkTasks(chat,now){
  if(!chat.journal)return;
  await chat.run(async()=>{
    let state=await chat.storage.get("state");
    if(!state?.binding||state.binding!==chat.env.BINDING_ID||
       !Object.values(state.taskBooks||{}).some(book=>book.jobs.some(job=>due(job,now))))return;
    await chat.prepareProfile(state);
    const peer=chat.journal.views.get(state)?.peer;
    const route=preferred(state,peer,side=>side==="QQ"||chat.env.ALEX_HAS_WX!==false);
    if(!route)return;
    const channel=route.side==="QQ"?chat.qq.chat:chat;
    if(channel!==chat){
      state=await channel.storage.get("state");
      await channel.prepareProfile(state);
    }
    const {archive,book}=context(channel,state);
    for(const id of book?.jobs.filter(job=>due(job,now)).map(job=>job.id)||[]){
      const job=context(channel,state).book?.jobs.find(j=>j.id===id);
      if(job&&due(job,now))await execute(channel,state,job,archive,now);
    }
  });
}
