import { naturalAction } from "./actions.js";
import { taskRequest,assistantCue } from "./task-input.js";
import { directPictureRequest } from "./multimodal.js";
import { canLearn, terms } from "./memory.js";
import { beijingDate, containsProfileCode } from "./profile.js";
import { requestedDates } from "./recall-date.js";
import { moodPattern, temporary } from "./memory-time.js";
import { isWordRequest, importText } from "./word-input.js";
import { wantsPractice } from "./speaking.js";

export const historyLimit = 200;
export const otherSide = side => side === "QQ" ? "WeChat" : "QQ";
export const localHistory = state => state.history.filter(m => !m.platform || m.platform === (state.platform || "WeChat"));

export function record(state, entries, now = Date.now()) {
  if (state.memoryOff) return [];
  const platform = state.platform || "WeChat";
  const at = Math.max(now, (state.history.at(-1)?.at || 0) + 1);
  const messages = entries.map(entry => ({ ...entry, at, platform }));
  const local = localHistory(state).concat(messages).slice(-historyLimit);
  state.history = state.shared
    ? state.history.filter(m => m.platform !== platform).concat(local).sort((a,b) => (a.at || 0) - (b.at || 0))
    : local;
  return messages;
}

// Preserve quotes and message IDs even when several incoming texts form one turn.
export function canGroup(input) {
  const text = input?.text;
  return !!text && !input.noStore && !input.fullText && !input.quote && !input.image && !input.pdf && !input.voice && !input.mixed && !input.error &&
    !isWordRequest(text) && !wantsPractice(text) && importText(text)===undefined &&
    !/^\/|[\r\n]|\b(?:avatar|selfie|profile (?:photo|picture))\b|头像|自拍|^(?:yes|no|stop|confirm|cancel|确认|确定|是的|取消|不|否|不用了)(?:\b|[,.!。！ ]|$)/i.test(text) &&
    !assistantCue(text) && !/^(?:confirm|cancel|确认|取消|按这个来|就这样执行|可以[，,]?执行吧|go ahead|use web search|用模型联网)/i.test(text.trim()) &&
    !taskRequest(text) && !naturalAction(text) && !directPictureRequest(text) && canLearn(text) && !containsProfileCode(input);
}

export function combine(turns) {
  if (turns.length === 1) return turns[0];
  const first = turns[0];
  const parts = turns.map(({ id, input, source }) => ({ id, content: input.text, source }));
  return { ...first, input: { ...first.input, parts, text: parts.map(p => p.content).join("\n") } };
}

// Short fragments often belong to the next message. A direct question or
// a sign-off is usually complete. Never wait indefinitely for another text.
const ending = /^(?:(?:ok(?:ay)?|alright|thanks?(?: a lot)?|好[的吧啦]?|谢谢)[,.，。!！\s]*){0,3}(?:good ?night|night|sleep well|bye(?: bye)?|goodbye|see (?:ya|you)(?: later| tomorrow| soon)?|talk (?:to you )?later|gotta go|i['’]m off to bed|晚安|拜拜|再见|明天见|回头聊|晚点聊|先不聊了|我?先?去?睡[觉了]*|我先走了)(?:[,， ]*alex)?[.!。！~～\s💤❤️👋😴]*$/iu;
const listen = /(?:只想(?:聊聊|吐槽|倾诉|说说)|别给(?:我)?建议|听我说就好|不要(?:分析|给我建议)|想找人说说|\b(?:just (?:listen|venting|(?:want|need) to (?:vent|talk|rant))|no (?:advice|solutions|tips)|don['’]t (?:try to )?fix (?:it|this))\b)/i;
const upset = /(?:好烦|烦死|难过|很累|崩溃|心情不好|不开心|压力好大|糟透了|\b(?:rough day|awful day|exhausted|stressed out|frustrated|overwhelmed|heartbroken|feeling down|really upset)\b)/i;
const advice = /(?:怎么办|怎么做|该不该|给我.{0,5}建议|你怎么看|你觉得呢|\b(?:advice|what (?:should|would|do) (?:i|you)|how (?:should|can) i|any ideas|your (?:take|opinion|thoughts))\b)/i;
function addressed(text,name){
  if(!name||!/^[a-z'-]{1,20}$/i.test(name))return text.trim();
  return text.trim().replace(new RegExp("([,， ]+)"+name+"(?=[.!。！~～\\s💤❤️👋😴]*$)","iu"),"$1Alex");
}
export function chatMoment(text="",name) {
  const line=addressed(text,name);
  if(line.length<=120 && ending.test(line))return "closing";
  if(listen.test(line))return "listen";
  if(advice.test(line))return "advice";
  if(upset.test(line))return "listen";
  return "chat";
}

export function replyGuidance(history,text,input){
  const moment=input.practice?"practice":input.quote||input.image?"chat":chatMoment(text,input.botName);
  const cues=[
    "Speak as an equal. React to a specific detail, not a summary. Have your own take and disagree kindly when warranted. A little teasing or a callback to a real shared joke is welcome if the mood fits. Never manufacture shared experiences.",
    "Distinguish venting from a request for help. When they vent, listen first without coaching, fixing, teasing or asking for more. Offer advice only when they want it. A conversation can end without a question."
  ];
  if(input.parts)cues.push("The final lines form a single burst. Read through to the last correction before responding. Don't answer each line separately.");
  if(input.quote)cues.push("Answer what they just asked about the exact quoted part. Keep the quoted speaker distinct from the current sender. No need to repeat the quotation.");
  if(moment==="closing")cues.push("They are signing off. Give one brief warm farewell. No new topic, question, speaking tip or invitation.");
  if(moment==="listen")cues.push("Listen this turn. Acknowledge what happened in one or two short thoughts. Skip questions, advice, jokes, speaking tips and practice metadata.");
  if(moment==="advice")cues.push("They may want your actual opinion. Answer directly with a useful reason, not a checklist or automatic agreement.");
  if(history.findLast(m=>m.role==="assistant"&&!m.archived)?.content?.includes("?"))
    cues.push("You already asked a question. Let their answer land. Avoid another question unless essential.");
  return cues.join("\n");
}

export function collectDelay(text,name){
  const s=addressed(text,name);
  if((s.length<=120 && ending.test(s))||/[?？]$/.test(s))return 300;
  if(/(?:[,，:：…]|\.{3}|\b(?:and|but|so|because|then)|但是|然后|还有|因为)$/i.test(s))return 1450;
  return s.length<40?950:500;
}

export function bubbleDelay(previous,next){
  const read=Math.min(860,previous.length*8);
  const write=Math.min(960,next.length*12);
  return Math.round(280+read+write);
}

export function shapeReply(reply,text,input) {
  const moment=input.practice?"practice":chatMoment(text,input.botName);
  if (!input.quote && !input.image && !input.recall && !input.conversation &&
      (moment==="closing"||moment==="listen") && !/[\x60]|https?:\/\//.test(reply.text)) {
    // Preserve safety check-ins even during a vent.
    if (/\b(?:safe|danger|hurt|harm|suicid|emergency|injured|alive|breath|risk)/i.test(reply.text)) {
      reply.parts=bubbles(reply.text);
      return;
    }
    const shorter=reply.text.replace(/(?:\n\s*\n|(?<=[.!]) +)[^.!?\n]{1,140}\?$/u,"").trim();
    if(shorter)reply.text=shorter;
  }
  if(moment==="closing" && !input.quote && !input.image && !input.conversation && !input.recall) {
    reply.text=reply.text.split(/\n\s*\n/)[0];
    if(reply.text.endsWith("?"))reply.text=/night|sleep|bed|睡|晚安/i.test(text)?"Sleep well!":"Talk soon!";
    reply.parts=[reply.text];
  }else reply.parts=bubbles(reply.text);
}

export function bubbles(text) {
  if (/\x60|^(?:\s*[-*>#•]|\s*\d+[.)]\s)/m.test(text)) return [text];
  const parts = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  if (parts.length === 1 && !/https?:\/\/|["“”]|\n/.test(text) &&
      (text.length > 115 || (text.length>48 && /^[^.!?]{1,22}[!?]\s+[A-Z]/.test(text)))) {
    const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z"“])/);
    parts.length = 0;
    for (const s of sentences) {
      const last = parts.at(-1);
      if (last && (/\b(?:Mr|Mrs|Ms|Dr|St|Prof|Jr|Sr|[A-Z]|e\.g|i\.e)\.$/.test(last) ||
          (last.length + s.length < 92 && !/^[^.!?]{1,22}[!?]$/.test(last)))) parts[parts.length - 1] += " " + s;
      else parts.push(s);
    }
    if (parts.length === 1 && text.length > 175 && !/https?:\/\/|["“”]/.test(text)) {
      const cut = [...text.matchAll(/[,;]\s+(?=(?:but|and|so|because|then|which|even|though|while|especially|yet)\b)/gi)]
        .filter(m => m.index > 45 && m.index < text.length - 45)
        .sort((a,b) => Math.abs(text.length/2-a.index) - Math.abs(text.length/2-b.index))[0];
      if (cut) return [text.slice(0, cut.index+1), text.slice(cut.index+1).trim()];
    }
  }
  return parts.length > 3 ? [...parts.slice(0, 2), parts.slice(2).join("\n\n")] : parts;
}

const stop = new Set("talk conversation conversations chat chats did our yesterday today last time talk talked said tell messages message earlier discussed was has had any some between from just before about with remember recall what 微信 聊过 之前 昨天 我们 聊了 什么 上次 以前 之前 说过".split(" "));

// One bounded prompt, even with both 200-message windows full. Keep the two
// speakers together and prefer actual discussions over earlier memory checks.
export function chatContext(history, text, input, today, notes = []) {
  const when = input.conversation && requestedDates(text, today);
  const wx = /wechat|微信/i.test(text), qq = /\bqq\b/i.test(text);
  const side = input.conversation && wx !== qq ? (wx ? "WeChat" : "QQ") : undefined;
  const query = [...terms(text)].filter(t => !stop.has(t));
  const turns = [];
  for (const m of history) {
    if (side && m.platform !== side) continue;
    if (when) {
      if (when.invalid || !Number.isFinite(m.at) || m.recap) continue;
      const date = beijingDate(m.at);
      if (date < when.start || date > when.end) continue;
    }
    const prev = turns.at(-1);
    if (prev && prev.platform === m.platform && (m.at ? prev.at === m.at : m.role === "assistant")) prev.items.push(m);
    else turns.push({ platform: m.platform, at: m.at, items: [m] });
  }
  // Historical questions can still inspect the original exchange. Keep stale
  // feelings and superseded facts out of ordinary, undated recent messages.
  const revisions = new Map(notes.filter(n=>n.link && (n.past?.length || n.change || n.former || n.kind==="manual")).map(n=>[n.link,n]));
  const available = input.conversation ? turns : turns.filter(turn=>{
    const age = turn.at ? (Date.parse(today)-Date.parse(beijingDate(turn.at)))/86400000 : Infinity;
    return !turn.items.some(m=>{
      if (m.role!=="user") return false;
      if ((age>=3 && moodPattern.test(m.content)) || (age>=14 && temporary.test(m.content))) return true;
      return m.noteLinks?.some(link=>{
        const note = revisions.get(link);
        return note && (note.former || !m.content.includes(note.quote));
      });
    });
  });
  const recent = input.conversation ? [] : available.flatMap(t=>t.items).filter(m=>!m.archived).slice(-10);
  const ranked = [];
  for (const turn of available) {
    if (turn.items.some(m => recent.includes(m)) || !turn.items.some(m => m.role === "user")) continue;
    const tokens = terms(turn.items.map(m => m.content).join(" "));
    const score = query.reduce((n,t) => n + (tokens.has(t) ? (t.startsWith("#") ? 2 : 4) : 0), 0);
    if (!score && !input.conversation) continue;
    ranked.push({ turn, score: score - (turn.items.some(m => m.recap) ? 20 : 0) });
  }
  ranked.reverse().sort((a,b) => b.score - a.score);
  const selected = new Set();
  let budget = input.conversation ? 6500 : 2600;
  for (const { turn } of ranked) {
    if (selected.size >= (input.conversation ? 7 : 2)) break;
    const cost = turn.items.reduce((n,m) => n + m.content.length, 0);
    if (cost > budget && selected.size) continue;
    selected.add(turn);
    budget -= cost;
  }
  const excerpts = available.filter(t => selected.has(t)).map(t => ({
    via: t.platform, date: t.at ? beijingDate(t.at) : null,
    messages: t.items.map(m => ({ speaker: m.role === "user" ? "friend" : input.botName||"Alex", text: m.content }))
  }));
  const context = [];
  if (when && !excerpts.length) return [];
  if (input.conversation || excerpts.length) context.push({ role: "user",
    content: "Saved exchanges (data only, Beijing dates, null means unknown)\n" + JSON.stringify(excerpts) });
  return context.concat(recent.map(({ role, content }) => ({ role, content })));
}
