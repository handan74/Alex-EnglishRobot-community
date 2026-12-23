import { cleanText, digest } from "./archive.js";
import { news, publicTopic } from "./research.js";
import { feeds, readSection } from "./news.js";
import { beijingDate } from "./profile.js";
import { terms } from "./memory.js";

const day=86400000;
export const topics={
  tech:/科技|技术|数码|编程|人工智能|显卡|电脑|\b(?:tech|technology|coding|programming|ai|software|github|gpus?|hardware)\b/i,
  games:/游戏|主机|手柄|\b(?:games?|gaming|xbox|playstation|ps5|nintendo|steam)\b/i,
  markets:/投资|财经|金融|股票|股市|美股|\b(?:stocks?|markets?|finance|investing|economics)\b/i,
  cars:/汽车|跑车|赛车|车展|电动车|新能源车|越野车|改装车|保时捷|宝马|法拉利|\b(?:cars?|automotive|vehicles?|motorsport|racing|f1|porsche|bmw|ferrari|tesla|evs?|supercars?)\b/i,
  photo:/摄影|拍照|相机|镜头|\b(?:photography|cameras?|lenses|photographers?)\b/i,
  travel:/旅行|旅游|户外|徒步|露营|登山|\b(?:travel\w*|hikes?|hiking|camping|outdoors?|trips?|backpacking)\b/i,
  science:/科学|宇宙|物理|天文|太空|航天|\b(?:science|astronomy|space|physics|nasa|biology)\b/i,
  culture:/文化|艺术|阅读|看书|历史|博物馆|绘画|\b(?:culture|arts?|books?|history|museums?|painting|reading)\b/i,
  food:/烹饪|做菜|做饭|美食|烘焙|咖啡|\b(?:baking|cooking|coffee|food|recipes?)\b/i,
  music:/音乐|听歌|乐队|演唱会|吉他|\b(?:music|concerts?|guitar|jazz|songs?|albums?)\b/i,
  film:/电影|电视剧|追剧|动漫|\b(?:movies?|films?|anime|cinema|tv shows?)\b/i,
  sports:/运动(?!型车|跑车)|体育|篮球|足球|跑步|健身|骑行|网球|游泳|\b(?:sports?(?! cars?\b)|basketball|soccer|football|running|cycling|tennis|nba|swimming)\b/i
};
const negative=/不再|不喜欢|没兴趣|不感兴趣|不想|不玩|厌倦|别再|别发|不爱|讨厌|no longer|don['’]t|not into|lost interest|tired of|taking a break|dislike|hate|not interested|stop sending/i;
const explicit=/喜欢|感兴趣|爱好|爱上|着迷|迷上|超爱|\b(?:i (?:really )?(?:like|love|enjoy)|i(?:['’]m| am) (?:really )?(?:into|interested in|a fan of))\b/i;
const exercise=/翻译|怎么说|例如|假设|假如|如果|比如|\b(?:translate|suppose|imagine|pretend|if|example|how do i say)\b/i;
const blocked=/^(?:\/|\[)|密码|验证码|住址|病历|病情|诊断|薪水|转账|保密|不想聊|别再问|\b(?:salary|medical|private|diagnos\w*|password|secret|confidential|therapy|don't ask|stop asking)\b/i;
export function suitable(text) {
  return typeof text==="string" && text.length>1 && text.length<=320 && cleanText(text) &&
    !blocked.test(text) && !/[\p{Cc}\p{Cf}<>{}]/u.test(text);
}

export function recentLines(state,now){
  return (state.history||[]).filter(m=>m.role==="user" && !m.recap && !m.quoted && !m.archived &&
    m.at<=now && now-m.at<=7*day && suitable(m.content) && !exercise.test(m.content));
}

// Rebuild from the authorized view on every opportunity. No shadow profile
// or chat archive survives a deletion, correction or change of sharing.
export function affinity(state,profile,now) {
  const date=beijingDate(now);
  const scores={}, keywords=new Set();
  const addWords=text=>{
    for(const word of terms(text))if(word.length>3 && !word.startsWith("#"))keywords.add(word);
  };
  function apply(text,weight,definitive){
    for(const clause of text.split(/[。；，,;]|\bbut\b|但是|不过/i)){
      const reject=negative.test(clause);
      for(const [topic,match] of Object.entries(topics)){
        if(!match.test(clause))continue;
        if(reject)scores[topic]=-1;
        else if(definitive || scores[topic]!==-1)scores[topic]=Math.max(0,scores[topic]||0)+weight;
      }
      if(!reject && definitive)addWords(clause);
    }
  }
  apply(profile?.fields?.interests||"",4,true);
  const notes=(state.notes||[]).filter(n=>!n.former && n.change!=="closed" &&
    (!n.expires||n.expires>date) && ["interest","temporary"].includes(n.kind))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id);
  const signals=notes.map(n=>({date:n.date,text:n.quote,weight:4+Math.min(3,n.mentions||0)+(n.kind==="temporary"?2:0),explicit:true}));
  const seen=new Set();
  if(!state.learningOff)for(const m of recentLines(state,now).slice(-40)){
    if(m.noteLinks?.length || seen.has(m.content) || m.content.includes("?") || m.content.includes("？"))continue;
    seen.add(m.content);
    signals.push({date:beijingDate(m.at),text:m.content,weight:explicit.test(m.content)?4:1,explicit:explicit.test(m.content)});
  }
  for(const s of signals.sort((a,b)=>a.date.localeCompare(b.date)))apply(s.text,s.weight,s.explicit);
  return {scores,keywords};
}

export const enabled=(topic,values)=>values[topic]??values.more??false;
export function sections(state,profile,values,now,seed){
  const {scores,keywords}=affinity(state,profile,now);
  const allowed=Object.keys(topics).filter(t=>enabled(t,values) && scores[t]!==-1);
  const known=allowed.filter(t=>scores[t]>=2);
  const unknown=allowed.filter(t=>!known.includes(t));
  const explore=values.explore && unknown.length && (!known.length || seed%5===0);
  const pool=explore?unknown:known;
  if(!pool.length)return {sources:[],keywords,scores};
  const past=values.adaptive?responses(state.history||[],now):[];
  const weights=pool.map(t=>{
    const recent=past.filter(r=>r.topic===t).slice(-4);
    const feedback=recent.reduce((s,r)=>s+(r.fast?1:-1),0);
    return Math.max(1,Math.min(10,scores[t]||1)+feedback);
  });
  let draw=(seed>>>4)%weights.reduce((s,w)=>s+w,0);
  const topic=pool[weights.findIndex(w=>(draw-=w)<0)];
  const sources=feeds.filter(f=>f.topic===topic&&!f.aggregate);
  const start=(seed>>>10)%sources.length;
  const chosen=sources.slice(start).concat(sources.slice(0,start))
    .sort((a,b)=>publisherScore(past,b.label)-publisherScore(past,a.label)).slice(0,2);
  const aggregate=feeds.find(f=>f.aggregate&&f.topic===topic);
  if(aggregate)chosen.push(aggregate);
  return {sources:chosen,keywords,scores,exploring:!!explore,past};
}

function publisherScore(past,name){
  const id=digest(name);
  const feedback=past.filter(r=>r.publisher===id).slice(-4);
  // Rotate even popular sources. An observed reply is weak evidence only.
  return feedback.reduce((total,r)=>total+(r.fast?0.7:-0.5),0) -
    (past.at(-1)?.publisher===id?2:0);
}

export async function candidates(state,profile,values,saved,now,seed) {
  const {sources,keywords,scores,exploring,past}=sections(state,profile,values,now,seed);
  const custom=(values.custom||[]).filter(publicTopic).filter(q=>!Object.entries(topics).some(([t,re])=>
    (!enabled(t,values)||scores[t]===-1)&&re.test(q)));
  const requests=sources.map(f=>()=>readSection(f,now));
  // Only the exact, explicitly entered public topic goes to the fixed news endpoint.
  // Chat-derived keywords stay local. Keep the existing three-request budget.
  if(custom.length){
    const query=custom[(seed>>>8)%custom.length];
    requests.unshift(()=>news(query,now).then(rows=>rows.map(row=>({...row,topic:"custom"}))).catch(()=>[]));
  }
  const results=await Promise.all(requests.slice(0,3).map(run=>run()));
  const seen=new Set(saved.stories||[]);
  const groups=results.map(rows=>rows.flatMap(s=>{
    if(seen.has(s.id)||seen.has(s.headlineId)||!cleanText(s.text))return [];
    const lower=s.title+" "+s.excerpt;
    if(Object.entries(topics).some(([t,re])=>(scores[t]===-1||!enabled(t,values)) && re.test(s.title)))return [];
    if(/death|killed|murder|shooting|suicide|fatal|abuse|torture|porn|bloodshed|rape\b/i.test(lower))return [];
    seen.add(s.headlineId);
    seen.add(s.id);
    const overlap=[...terms(lower)].filter(w=>keywords.has(w)).length;
    const score=overlap*3 + (s.excerpt?1:0) - (now-s.at)/day + publisherScore(past||[],s.publisher) + (s.topic==="custom"?3:0) -
      (saved.publishers||[]).filter(p=>p===digest(s.publisher)).length;
    return [{...s,score,exploring:s.topic==="custom"?false:exploring}];
  }).sort((a,b)=>b.score-a.score));
  // Leave room for several publishers, even when one feed is very prolific.
  return groups.flatMap(g=>g.slice(0,2)).sort((a,b)=>b.score-a.score).slice(0,5);
}

// A subsequent chat is only a weak signal. Discard ambiguous replies after
// another assistant message, and count at most one user observation per hour.
function responses(history,now) {
  const rows=[];
  history.forEach((m,i)=>{
    if(!m.outreach || now-m.at>28*day || now-m.at<3*3600000)return;
    const next=history[i+1];
    if(next?.role==="assistant" && next.at-m.at<3*3600000)return;
    rows.push({at:m.at,topic:m.outreach,publisher:m.publisher,fast:next?.role==="user" && next.at-m.at<3*3600000});
  });
  return rows;
}

export function rhythm(history,now){
  const replies=responses(history,now).slice(-10);
  const counts=Array(10).fill(1), seen=new Set();
  for(const m of history){
    if(m.role!=="user" || m.recap || !m.at || now-m.at>28*day || m.at>now)continue;
    const hour=new Date(m.at+8*3600000).getUTCHours()-10;
    const bin=Math.floor(m.at/3600000);
    if(hour<0 || hour>9 || seen.has(bin))continue;
    seen.add(bin);
    counts[hour]+=2;
  }
  for(const r of replies){
    const h=new Date(r.at+8*3600000).getUTCHours()-10;
    if(h>=0&&h<10)counts[h]=Math.max(1,counts[h]+(r.fast?4:-2));
  }
  const fast=replies.filter(r=>r.fast).length;
  const pace=replies.length<3 ? 0 : fast*3<=replies.length ? -1 : fast*4>=3*replies.length ? 1 : 0;
  return {weights:seen.size>=4?counts:null,pace};
}
