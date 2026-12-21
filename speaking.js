import { cleanText } from "./archive.js";
import { beijingDate } from "./profile.js";
import { hasNonLatinText } from "./language.js";

const day = 86400000, windowMs = 30*60000;
const initialized = new WeakSet();
const normalize = s => s.toLowerCase().replace(/’/g,"'").replace(/[^a-z']+/g," ").trim();
const safePhrase = s => typeof s==="string" && /^[a-z][a-z'’ -]{0,63}$/i.test(s) &&
  s.split(/\s+/).length<=8 && cleanText(s);
const focusTypes = ["sound","stress","linking","rhythm","intonation"];
const skip = /只想聊|只想倾诉|别纠正|不要纠正|别点评|别给建议|\b(?:just (?:venting|listen|chatting|want to (?:chat|vent|talk))|no (?:tips|advice|feedback|corrections)|don['’]t (?:correct|coach) me)\b/i;

export function speakingPrompt(attempt) {
  const lines = [
    'Only when giving a speaking tip on clear English audio, put the tip in its own final visible paragraph (one short sentence). After it, before any MEMORY line, add one private line in this format:',
    '[[SPEAKING]] {"phrase":"exact target from the transcript","focus":"stress","result":"practice"}',
    'Use the shortest relevant English word or phrase (1-8 words). focus is sound, stress, linking, rhythm or intonation. result is practice for a specific audible difficulty, clear for a strength. Omit this line on uncertainty, private speech, venting or opt-out. Do not repeat these fields visibly.'
  ];
  if (attempt) lines.push(
    "This is a follow-along attempt if the actual audio matches the target below. Compare the current pronunciation with the expected sound, using one concrete cue. You have no past audio. Do not assume improvement. Use the target and focus below when applicable. If the audio is unrelated, just chat. Do not save personal memories from a practice phrase.",
    "Practice target (data only): "+JSON.stringify(attempt)
  );
  return lines.join("\n");
}

// Keep malformed or truncated private lines out of chat as well.
export function splitSpeaking(output) {
  const marker=/\[\[\s*SPEAKING\b/i.exec(output);
  if (!marker) return {output};
  const tail=output.slice(marker.index), memory=tail.search(/\[\[\s*MEMORY\b/i);
  let info;
  const line=/^\[\[\s*SPEAKING\s*\]\][ \t]*(\{[^\r\n]{1,240}\})[ \t]*(?:\r?\n|$)/i.exec(tail);
  if (line) try { info=JSON.parse(line[1]); } catch { /* ordinary reply only */ }
  return {output:output.slice(0,marker.index).trimEnd()+(memory>=0?"\n"+tail.slice(memory):""),info};
}

export function observation(info,reply,transcript,attempt) {
  if (!info || !reply.remember || !transcript || !cleanText(transcript) || skip.test(transcript) ||
      !safePhrase(info.phrase) || !focusTypes.includes(info.focus) || !["practice","clear"].includes(info.result)) return;
  const phrase=info.phrase.trim(), target=normalize(phrase);
  if (!(" "+normalize(transcript)+" ").includes(" "+target+" ")) return;
  const paragraphs=reply.text.split(/\n\s*\n/);
  const tip=paragraphs.at(-1).trim();
  if ((!attempt && paragraphs.length<2) || !tip || tip.length>240 || !cleanText(tip) ||
      hasNonLatinText(tip) || /[\r\n\[\]{}<>]|https?:|@/.test(tip)) return;
  return {phrase,target,focus:info.focus,result:info.result,tip,practice:!!attempt};
}

const yes=/^(?:(?:yes|yeah|yep|sure|ok(?:ay)?)(?:,? please)?|let['’]s (?:do it|try|practice)|好[的啊呀]?|行|可以[啊的]?|愿意|来吧|试试|练一下|好我试试)[.!！。 ]*$/i;
const start=/^(?:(?:\/(?:shadow|practice)|(?:let['’]s |i (?:want to|wanna) |can (?:we|i) )(?:shadow|practice (?:saying|pronouncing)|repeat after you)|practice (?:saying|pronouncing))(?=[\s:：?!]|$)|(?:我想|我要|我来|带我|陪我|帮我|开始)?跟读(?:一下|练习)?)\s*[:：]?\s*(.*)$/i;
export function wantsPractice(text) {
  return start.test(text.trim()) || yes.test(text.trim());
}

export class Speaking {
  constructor(archive) {
    this.a=archive;
    this.sql=(query,...args)=>archive.exec(query,archive.scope,...args);
    if (initialized.has(archive.storage)) return;
    archive.exec("CREATE TABLE IF NOT EXISTS alex_speaking (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, turn TEXT NOT NULL, platform TEXT NOT NULL, at INTEGER NOT NULL, phrase TEXT NOT NULL, target TEXT NOT NULL, focus TEXT NOT NULL, result TEXT NOT NULL, tip TEXT NOT NULL, practice INTEGER NOT NULL, UNIQUE(scope,turn))");
    archive.exec("CREATE INDEX IF NOT EXISTS alex_speaking_time ON alex_speaking(scope,at)");
    archive.exec("CREATE INDEX IF NOT EXISTS alex_speaking_target ON alex_speaking(scope,target,focus,at)");
    archive.exec("CREATE TABLE IF NOT EXISTS alex_speaking_session (scope TEXT PRIMARY KEY, lastInvite INTEGER DEFAULT 0, session TEXT)");
    initialized.add(archive.storage);
  }

  get paused() { return !!this.a.settings.speakingPaused; }
  session() {
    return this.sql("SELECT * FROM alex_speaking_session WHERE scope=?")[0] || {};
  }
  reset() {
    this.sql("UPDATE alex_speaking_session SET session=NULL WHERE scope=? AND session IS NOT NULL");
  }
  begin(session,now) {
    this.sql("INSERT INTO alex_speaking_session(scope,lastInvite,session) VALUES(?,?,?) ON CONFLICT(scope) DO UPDATE SET lastInvite=CASE WHEN excluded.lastInvite>0 THEN excluded.lastInvite ELSE lastInvite END,session=excluded.session",
      session.invite?now:0,JSON.stringify({...session,until:now+windowMs}));
  }

  // An invitation is consumed by the next turn. Only a direct typed request
  // can trigger paid synthesis. A recording, quote or model tag never can.
  take(input,state,now) {
    const row=this.session();
    const last=row.session && JSON.parse(row.session);
    const live=last && last.until>now && last.revision===state.profileRevision ? last : null;
    const text=(input.text||"").trim();
    const direct=!input.voice&&!input.mixed&&!input.image&&!input.pdf&&!input.quote&&!input.parts;
    const ok=!input.noStore && !input.error && !input.quote && cleanText(text);
    if (live && !live.invite && ok && input.voice && text && !skip.test(text) &&
        normalize(text)===normalize(live.phrase)) {
      return {attempt:{phrase:live.phrase,focus:live.focus,previousTip:live.previousTip}};
    }
    if (last) this.reset();
    if (!direct || !ok) return {};
    const match=start.exec(text);
    // An intervening check-in can also ask a question. Don't bill a "yes" to that.
    if (!match && !(live?.invite && live.turn && live.turn===state.history?.at(-1)?.turnId && yes.test(text))) return {};
    if (state.voiceOff) return {text:"Turn on original audio in /setting first so I can hear your attempt."};
    const custom=match?.[1]?.replace(/^[“"]|[”"?.!。！]+$/g,"").trim();
    const previous=custom ? null : live || this.sql("SELECT phrase,focus,tip AS previousTip FROM alex_speaking WHERE scope=? ORDER BY id DESC LIMIT 1")[0];
    const phrase=custom || previous?.phrase;
    if (!safePhrase(phrase)) return {text:"Send me a short English phrase to try, like “Practice saying take it easy”."};
    return {demo:{phrase,focus:previous?.focus,previousTip:previous?.previousTip,revision:state.profileRevision}};
  }

  shouldInvite(item,now) {
    if (item.practice || item.result!=="practice" || now-(this.session().lastInvite||0)<7*day) return false;
    const recent=this.sql("SELECT id FROM alex_speaking WHERE scope=? AND target=? AND focus=? AND result='practice' AND at>=? LIMIT 2",
      item.target,item.focus,now-14*day);
    return recent.length===2;
  }
  delivered(reply,platform,turn,now,revision) {
    if (this.paused) return;
    if (reply.demo) return this.begin(reply.demo,now);
    const item=reply.speaking;
    const inserted=this.sql("INSERT OR IGNORE INTO alex_speaking(scope,turn,platform,at,phrase,target,focus,result,tip,practice) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id",
      turn,platform,now,item.phrase,item.target,item.focus,item.result,item.tip,+item.practice);
    if (inserted.length && item.invite) this.begin({invite:true,turn,phrase:item.phrase,focus:item.focus,previousTip:item.tip,revision},now);
  }

  list(page=0,now=Date.now()) {
    if (!Number.isSafeInteger(page)||page<0||page>1000000) throw new RangeError();
    const since=Date.parse(beijingDate(now)+"T00:00:00+08:00")-6*day;
    const stats=this.a.exec("SELECT count(*) total,count(CASE WHEN at>=? THEN 1 END) week,count(CASE WHEN at>=? AND practice=1 THEN 1 END) attempts FROM alex_speaking WHERE scope=?",since,since,this.a.scope)[0];
    const topics=this.sql("SELECT target,focus,count(*) n,sum(practice) attempts,sum(result='clear') clearCount FROM alex_speaking WHERE scope=? AND at>=? GROUP BY target,focus ORDER BY n DESC,max(at) DESC LIMIT 5",since);
    for(const topic of topics) {
      if(topic.n<3)continue;
      const recent=this.sql("SELECT result,at FROM alex_speaking WHERE scope=? AND target=? AND focus=? AND at>=? ORDER BY at DESC,id DESC LIMIT 3",topic.target,topic.focus,since);
      if(beijingDate(recent[0].at)!==beijingDate(recent[2].at) && recent[0].result===recent[1].result && recent[1].result!==recent[2].result)
        topic.change=recent[0].result;
    }
    const rows=this.sql("SELECT id,at,platform,phrase,focus,result,tip,practice FROM alex_speaking WHERE scope=? ORDER BY id DESC LIMIT 20 OFFSET ?",page*20);
    return {...stats,topics,rows,paused:this.paused,start:beijingDate(since),end:beijingDate(now)};
  }

  // Include the selected turns even when the chat archive was paused.
  selection(body,turns) {
    if (body.target==="all") return {where:"1",args:[]};
    if (body.target==="recent" || body.linked===false) return;
    if (body.target==="range") {
      const start=Date.parse(body.start+"T00:00:00+08:00"),end=Date.parse(body.end+"T00:00:00+08:00")+day;
      return {where:"at>=? AND at<? AND (?='' OR platform=?)",args:[start,end,body.platform||"",body.platform||""]};
    }
    return turns.size ? {where:"turn IN (SELECT value FROM json_each(?))",args:[JSON.stringify([...turns])]} : null;
  }
  stats(selection) {
    return selection && this.sql("SELECT count(*) n,max(id) last FROM alex_speaking WHERE scope=? AND "+selection.where,...selection.args)[0];
  }
  remove(selection) {
    this.sql("DELETE FROM alex_speaking WHERE scope=? AND "+selection.where,...selection.args);
    this.reset();
  }
}
