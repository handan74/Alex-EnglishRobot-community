import { cleanText, digest } from "./archive.js";
import { beijingDate } from "./profile.js";
import { record } from "./dialogue.js";
import { ensureSchedule } from "./channels.js";
import { affinity, candidates, topics as interests, rhythm } from "./discovery.js";
import { publicTopic } from "./research.js";
import { decide } from "./outreach.js";

const minute = 60000, hour = 60*minute, day = 24*hour;
const midnight = date => Date.parse(date+"T00:00:00+08:00");
const key = scope => "companion:"+scope;
const defaults = {enabled:true, WeChat:true, QQ:true, follow:true, news:true, tech:true, games:true, markets:true,
  cars:true,more:true,explore:true,adaptive:true,smart:true};
function choices(saved,ai){
  const values={...defaults,...saved.values};
  // Old "more" applied to all eight additional sections.
  for(const topic of Object.keys(interests))values[topic]??=values.more;
  values.custom??=[];
  if(!ai)values.smart=false;
  return values;
}

export function validChoices(values) {
  return !!values && Object.keys(values).every(k=>Object.hasOwn(defaults,k)||
    Object.hasOwn(interests,k)&&typeof values[k]==="boolean"||k==="custom"&&
    Array.isArray(values.custom)&&values.custom.length<=20&&values.custom.every(publicTopic)&&
    new Set(values.custom.map(v=>v.toLowerCase())).size===values.custom.length) &&
    Object.keys(defaults).every(k=>typeof values[k]==="boolean") &&
    (!values.enabled || values.WeChat || values.QQ);
}

export async function companionStatus(storage,state,peer,now=Date.now(),ai=true) {
  const saved = await storage.get(key(state.scope)) || {};
  const values=choices(saved,ai);
  const quiet = Math.max(state.quietUntil||0,peer?.quietUntil||0);
  const waiting = (saved.at || 0) > Math.max(lastChat(state),lastChat(peer));
  return {values, customTopics:true, ai, waiting, quietUntil:quiet>now?quiet:0, unconfirmed:!!saved.unconfirmed,
    revision:digest([state.scope,values,quiet])};
}

export async function updateCompanion(chat,state,peer,values,resume) {
  const name=key(state.scope);
  const saved=await chat.storage.get(name) || {};
  if(resume){state.quietUntil=0;if(peer)peer.quietUntil=0}
  await chat.journal.save(state,tx=>tx.put(name,{...saved,values}));
}

// Only timestamps are kept here, including for messages excluded from history.
export function activity(state,input,reply,now=Date.now()) {
  const text=(input.text || "").trim();
  if(input.error || reply.signIn || reply.verify || reply.study || text.startsWith("/") ||
      !(reply.remember!==undefined || input.voice || input.image || input.noStore)) return;
  state.lastChatAt=now;
  if(input.quote || input.image || input.pdf || /翻译|怎么说|举例|例句|假设|比如|如果|引用|\b(?:translate|translation|example|imagine|pretend|if|how (?:do|would|can) i say)\b/i.test(text))return;
  const tomorrow=midnight(beijingDate(now))+day;
  let until=0;
  if(/以后(?:都)?(?:别|不要)(?:主动)?(?:找我|打扰我|给我发消息)|\b(?:never (?:message|text|contact) me again|stop (?:sending me )?(?:extra messages|check-ins for good))\b/i.test(text)) until=Number.MAX_SAFE_INTEGER;
  else if(/(?:别|不要|不用)(?:再|主动)?(?:打扰我|找我|发消息|联系我|给我发消息)|免打扰|想静静|想一个人待|(?:今天|一整天).{0,6}忙|\b(?:(?:don['’]t|do not) (?:disturb|bother|contact|text|message) me|leave me alone|need (?:some )?space|busy (?:all day|today))\b/i.test(text)) until=tomorrow;
  else if(/我(?:现在|这会儿|正在|有点|很|特别|在|还在){0,3}忙|开会中|在开会|在上课|在开车|晚点(?:再)?聊|先不聊|\b(?:i(?:['’]m| am) (?:really |pretty |too )?(?:busy|driving|in (?:a meeting|class))|talk later|can['’]t talk)\b/i.test(text)) until=now+3*hour;
  if(until && until!==Number.MAX_SAFE_INTEGER && /明天|\btomorrow\b/i.test(text))until=tomorrow+day;
  if(until) state.quietUntil=Math.max(state.quietUntil||0,until);
}

function lastChat(raw) {return raw?.lastChatAt || 0}
function recent(state,platform) {
  return state.history.findLast(m=>m.role==="user" && m.platform===platform)?.at || 0;
}
export function preferred(state,peer,eligible) {
  const other=state.platform==="QQ"?"WeChat":"QQ";
  const choices=[[state.platform,state],[other,peer]]
    .filter(([side,raw])=>raw?.active && eligible(side,raw))
    .map(([side,raw])=>({side,raw,at:Math.max(lastChat(raw),recent(state,side))}));
  return choices.sort((a,b)=>b.at-a.at || (a.side==="WeChat"?-1:1))[0];
}

// Both transports enter through the same serialized journal. Reserve both
// markers in its transaction before contacting either platform.
export function reserveDaily(state,peer,morning,date,now) {
  const field=morning?"lastMorning":"lastDaily";
  if(state[field]===date)return false;
  if(peer){
    ensureSchedule(peer);
    if(peer[field]===date)return false;
    const choice=preferred(state,peer,(_,raw)=>{
      if(raw.paused || raw[morning?"morningOff":"eveningOff"])return false;
      const time=morning?raw.morningTime:raw.time;
      return now<Date.parse(date+"T"+time+":00+08:00")+10*minute;
    });
    if(choice?.side!==state.platform)return false;
    peer[field]=date;
    state.lastCheckIn=[state.lastCheckIn,peer.lastCheckIn].filter(Boolean).sort().at(-1);
  }
  state[field]=date;
  return true;
}

// Stable across restarts, no catch-up after an offline minute.
export function slots(scope,date,pattern={}) {
  const hash=digest(["extra",scope,date]);
  const draw=i=>parseInt(hash.slice(i,i+8),16);
  const count=pattern.pace<0 ? (draw(0)%3===0?1:0) :
    pattern.pace>0 ? [0,1,1,2,2][draw(0)%5] : draw(0)%3;
  if(!count)return [];
  const start=midnight(date)+10*hour;
  if(pattern.weights){
    const choose=(n,first=-Infinity)=>{
      const pool=Array.from({length:600},(_,i)=>i).filter(i=>Math.abs(first-i)>=181);
      const weight=i=>pattern.weights[Math.floor(i/60)];
      let r=draw(n)%pool.reduce((sum,i)=>sum+weight(i),0);
      return pool.find(i=>(r-=weight(i))<0);
    };
    const first=choose(8);
    const positions=count===1?[first]:[first,choose(16,first)].sort((a,b)=>a-b);
    return positions.map(i=>start+i*minute);
  }
  return count===1 ? [start+draw(8)%600*minute] :
    [start+draw(8)%208*minute,start+(392+draw(16)%208)*minute];
}

function nearDaily(raw,now,date) {
  if(!raw.active || raw.paused)return false;
  const times={...raw};
  ensureSchedule(times);
  return [!times.morningOff && times.morningTime,!times.eveningOff && times.time]
    .some(time=>time && Math.abs(Date.parse(date+"T"+time+":00+08:00")-now)<hour);
}

const sharedTopics=[
  [interests.cars,[
    "If you could borrow any car for a Sunday drive, what would you pick?",
    "A great road and a good playlist sound like a pretty perfect afternoon to me."
  ]],
  [interests.games,[
    "Some games are worth booting up just to wander around. Which world would you go back to?",
    "Would you rather replay an old favorite tonight or take a chance on something new?",
    "What's a game where you actually stopped to listen to the music?"
  ]],
  [interests.tech,[
    "What's a tiny feature you wish every app had?",
    "I love it when a boring little shortcut saves a ridiculous amount of time.",
    "If you could build one gadget purely for fun, what would it do?"
  ]],
  [interests.travel,[
    "I think the best part of a trip might be the first walk with no plan.",
    "You've got a free afternoon in a new city. Street food first, or a long walk?",
    "I could make a case for a tiny weekend trip with just a backpack."
  ]]
];

const thoughts=[
  "I think a good walk counts as a plan all by itself.",
  "If today had a soundtrack, what would be playing right now?",
  "You know that tiny moment when a song gets to the part you love? Best part of headphones.",
  "I've got a very unserious question. Sweet or salty popcorn?",
  "A rainy window and a good playlist would be a pretty solid combo right now.",
  "What's one thing you'd happily spend a whole afternoon getting lost in?",
  "I vote for more days where doing absolutely nothing counts as a good plan.",
  "Which would you pick for a little escape today, the mountains or the sea?",
  "Sometimes I think a ten-minute break deserves a much better name. Tiny vacation, maybe?",
  "Is there a game or movie you'd love to experience for the first time again?",
  "I hope there's a little corner of today that's just yours.",
  "Hey, want to trade a completely random thought?"
];

export async function compose(state,profile,values,saved,now) {
  const date=beijingDate(now);
  const seed=parseInt(digest([date,now-now%minute,state.scope]).slice(0,8),16);
  const fresh=state.notes.filter(n=>!n.former && n.change!=="closed" && (!n.expires||n.expires>date));
  const pick=lines=>lines.slice(seed%lines.length).concat(lines.slice(0,seed%lines.length))
    .find(line=>!saved.recent?.includes(digest(line)));
  const mood=fresh.findLast(n=>n.kind==="mood" && date===n.date);
  if(mood && !/开心|心情(?:很好|好|不错)|happy|good mood/i.test(mood.quote)){
    if(!values.follow || mood.asked)return;
    const text=pick(["Just sending a little company your way. No need to say anything.",
      "Hey, I'm here if you feel like talking. Quiet company works too.",
      "Hope you get a little room to breathe today. No rush to reply."]);
    return text && {text,note:mood};
  }
  if(values.follow && !(Date.parse(date)-Date.parse(state.lastCheckIn)<3*day)){
    const note=fresh.findLast(n=>!n.asked && ["plan","project"].includes(n.kind) &&
      (n.end ? n.end<date && Date.parse(date)-Date.parse(n.end)<=3*day :
      n.date<date && Date.parse(date)-Date.parse(n.date)<=3*day));
    if(note){
      const text=pick(note.kind==="project"?
        ["How's that project coming along?","Any little wins on that project lately?"]:
        note.end ? ["Hey, how did things go? I'd love to hear about it if you're up for it.",
          "How are you feeling about how things went?","Hey, did things go the way you hoped?"]:
        ["How are those plans shaping up?","Hey, how are you feeling about those plans now?"]);
      if(text)return {text,note};
    }
  }
  const {scores}=affinity(state,profile,now);
  const likes=pattern=>Object.keys(interests).some(k=>scores[k]>=2 && pattern===interests[k]);
  if(values.news && (seed%3!==0 || !saved.recent?.length)){
    const stories=await candidates(state,profile,values,saved,now,seed);
    if(stories.length){
      const intro=["Thought you might like this one.","This caught my eye.","Curious what you make of this."];
      return {...stories[0],text:intro[seed%intro.length]+"\n"+stories[0].text};
    }
  }
  const topics=values.follow && seed%4!==0 ? sharedTopics.filter(([match])=>likes(match)).flatMap(([,lines])=>lines) : [];
  const text=(topics.length && pick(topics)) || pick(thoughts);
  if(text)return {text};
}

// Freeze today's timing before the first opportunity. Later replies, settings
// edits and restarts cannot create extra slots. Store no transcripts or scores.
async function todayPlan(chat,scope,date,now,saved,values){
  if(saved.plan?.date===date)return saved.plan.times;
  let pattern;
  if(values.adaptive){
    const wx=await chat.storage.get("state");
    if(wx?.binding!==chat.env.BINDING_ID)return [];
    await chat.prepareProfile(wx);
    if(!(wx.shared||chat.profiles.single) || wx.scope!==scope || wx.memoryOff)return [];
    if(!wx.learningOff)pattern=rhythm(wx.history,now);
  }
  const times=slots(scope,date,pattern);
  saved.plan={date,times};
  await chat.storage.put(key(scope),saved);
  return times;
}

async function snapshot(chat,scope,date,now,values){
  let state=await chat.storage.get("state");
  if(!state || state.binding!==chat.env.BINDING_ID)return;
  let profile=await chat.prepareProfile(state);
  if(!(state.shared||chat.profiles.single) || state.memoryOff || state.scope!==scope)return;
  const peer=chat.journal.views.get(state).peer;
  if([state,peer].filter(Boolean).some(raw=>raw.pending || raw.quietUntil>now || nearDaily(raw,now,date)))return;
  const latest=Math.max(lastChat(state),lastChat(peer),recent(state,"WeChat"),recent(state,"QQ"));
  if(now-latest<hour || now-latest>7*day)return;
  const choice=preferred(state,peer,side=>values[side]);
  if(!choice)return;
  const channel=choice.side==="QQ"?chat.qq.chat:chat;
  if(channel!==chat){
    state=await channel.storage.get();
    profile=await channel.prepareProfile(state);
    if(!(state.shared||chat.profiles.single) || state.scope!==scope || state.memoryOff)return;
  }
  const other=chat.journal.views.get(state).peer;
  state.lastCheckIn=[state.lastCheckIn,other?.lastCheckIn].filter(Boolean).sort().at(-1);
  const revision=digest([state.space,state.platform,latest,state.lastCheckIn,state.learningOff,state.profileRevision,state.history,state.notes,
    chat.journal.views.get(state).archive?.settings]);
  return {channel,state,other,profile,latest,revision};
}

async function prepare(chat,scope,date,now) {
  const saved=await chat.storage.get(key(scope)) || {};
  const values=choices(saved,chat.env.ALEX_COMPANION_AI==="on");
  if(!values.enabled || now-(saved.at||0)<3*hour)return;
  const times=await todayPlan(chat,scope,date,now,saved,values);
  const slot=times.find(at=>now>=at && now<at+minute);
  if(!slot || saved.checked>=slot)return;
  const view=await snapshot(chat,scope,date,now,values);
  if(!view || view.latest<=(saved.at||0))return;
  if(view.state.learningOff)values.adaptive=false;
  // Reserve the model opportunity BEFORE any external request, including
  // failures and decisions to stay silent. At most two paid attempts per day.
  saved.checked=slot;
  await chat.storage.put(key(scope),saved);
  return {...view,slot,saved,values};
}

async function finish(chat,scope,date,now,job,output){
  if(Date.now()>=job.slot+minute)return;
  const saved=await chat.storage.get(key(scope));
  if(saved?.checked!==job.slot || saved.at!==job.saved.at || digest(saved.values||null)!==digest(job.saved.values||null))return;
  const view=await snapshot(chat,scope,date,now,job.values);
  if(!view || view.revision!==job.revision)return;
  const {state,other,channel}=view;
  if(output.note){
    const note=state.notes.find(n=>n.id===output.note.id);
    if(!note || note.asked || note.change==="closed")return;
    note.asked=true;
    state.lastCheckIn=date;if(other)other.lastCheckIn=date;
  }
  const {text,source,id}=output;
  saved.at=now;
  saved.unconfirmed=true;
  saved.recent=[...(saved.recent||[]),digest(output.opener||text)].slice(-7);
  if(output.thread)saved.threads=[...(saved.threads||[]).filter(t=>now-t.at<14*day),{at:now,key:output.thread}].slice(-12);
  if(id){
    saved.stories=[...(saved.stories||[]),id,output.headlineId].slice(-40);
    saved.publishers=[...(saved.publishers||[]),digest(output.publisher)].slice(-5);
  }
  await chat.journal.save(state,tx=>tx.put(key(scope),saved));
  try{
    const message=source?text+"\n"+source:text;
    const sent=await channel.send(state,message,"companion-"+job.slot);
    const entry={role:"assistant",content:text,id:sent};
    if(job.values.adaptive){
      entry.outreach=output.topic||"chat";
      if(output.publisher)entry.publisher=digest(output.publisher);
    }
    channel.storeArchive(state,record(state,[entry],now));
    saved.unconfirmed=false;
    await chat.journal.save(state,tx=>tx.put(key(scope),saved));
  }catch{console.warn("Companion delivery unconfirmed")}
}

export async function checkCompanion(chat,now) {
  if(!chat.journal?.enabled || (!chat.qq?.chat&&!chat.profiles?.single) || chat.env.ALEX_COMPANION!=="on")return;
  const scope=chat.profiles.binding+(chat.profiles.single?'':chat.profiles.qqBinding);
  const date=beijingDate(now);
  const hourOfDay=(now-midnight(date))/hour;
  if(hourOfDay<10 || hourOfDay>=20)return;
  const job=await chat.run(()=>prepare(chat,scope,date,now));
  if(!job)return;
  const {state,profile,values,saved}=job;
  // Never hold the chat queue while waiting on a publisher or a model.
  const base=await compose(state,profile,{...values,news:values.news&&!values.smart},saved,now);
  if(!base)return;
  let output=base;
  if(values.smart){
    const seed=parseInt(digest([scope,job.slot]).slice(0,8),16);
    const stories=values.news && !base.note ? await candidates(state,profile,values,saved,now,seed) : [];
    if(Date.now()>=job.slot+minute)return;
    if(values.news && !base.note){
      const valid=await chat.run(async()=>{
        const current=await chat.storage.get(key(scope));
        if(digest(current.values||null)!==digest(saved.values||null))return false;
        return (await snapshot(chat,scope,date,now,values))?.revision===job.revision;
      });
      if(!valid)return;
    }
    try{output=await decide(chat.env,state,profile,values,saved,now,base,stories)}
    catch{console.warn("Companion decision unavailable");return}
  }
  if(output)await chat.run(()=>finish(chat,scope,date,now,job,output));
}
