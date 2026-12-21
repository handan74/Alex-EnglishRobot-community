import { createHash } from "node:crypto";
import { beijingDate, containsProfileCode } from "./profile.js";
import { canLearn, terms } from "./memory.js";
import { requestedDates } from "./recall-date.js";

export const digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export const defaults = { enabled:false, recall:false, images:false, audio:false, initialized:false };
export const cleanText = text => typeof text === "string" && canLearn(text) &&
  !containsProfileCode({text}) && !/^\s*\/(?:pair|setting|profile|verify|forget|clear|remember|memory|status)\b/i.test(text);
export const keyOf = m => m.archiveKey || digest([m.platform, m.role, m.id ?? null, m.itemId ?? null, m.at ?? null, m.content]);
const turnOf = m => m.turnId || digest([m.platform,m.at || keyOf(m)]);

// Keep separate occurrences of identical, undated messages. Persist their
// keys before filtering or deleting anything, so positions can change safely.
export function prepareImport(history) {
  const previous = new Map();
  return history.map((m, position) => {
    if (m.at) {
      previous.delete(m.platform);
      return m;
    }
    const archiveKey = m.archiveKey || (m.id != null || m.itemId != null
      ? keyOf(m) : digest(["legacy", keyOf(m), m.index ?? position]));
    const turnId = m.turnId || (m.role === "assistant" && previous.get(m.platform)) || archiveKey;
    previous.set(m.platform, turnId);
    return { ...m, archiveKey, turnId };
  });
}
const publicFields = "id,at,day,platform,role,content,kind,legacy,status,quoted,attachment,clipped";
const maxPage = 50;
const dayPattern = /^\d{4}-\d\d-\d\d$/;
export function validDate(day) {
  return typeof day==="string" && dayPattern.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10)===day;
}

const ignored=new Set("did our conversation conversations chat chats talk talked messages yesterday today last time what said tell remember 微信 聊过 之前 昨天 昨晚 前天 我们 聊了 什么 上次 说过".split(" "));
const initialized=new WeakSet();
export class Archive {
  constructor(storage, scope) {
    this.storage = storage;
    this.scope = scope;
    this.exec = (sql,...args) => Array.from(storage.sql.exec(sql,...args));
    if (!initialized.has(storage)) {
      this.exec(`CREATE TABLE IF NOT EXISTS alex_archive (
        id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, msg TEXT NOT NULL, turn TEXT NOT NULL,
        at INTEGER NOT NULL, day TEXT NOT NULL, platform TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL,
        kind TEXT NOT NULL, legacy INTEGER NOT NULL, status TEXT NOT NULL, quoted INTEGER NOT NULL, attachment INTEGER NOT NULL,
        clipped INTEGER NOT NULL, links TEXT NOT NULL, recap INTEGER NOT NULL, revision TEXT NOT NULL, UNIQUE(scope,msg))`);
      this.exec("CREATE INDEX IF NOT EXISTS alex_scope ON alex_archive(scope,id)");
      this.exec("CREATE INDEX IF NOT EXISTS alex_days ON alex_archive(scope,day,id)");
      this.exec("CREATE INDEX IF NOT EXISTS alex_turn ON alex_archive(scope,turn)");
      this.exec("CREATE TABLE IF NOT EXISTS alex_media(entry INTEGER, seq INTEGER, chunk TEXT NOT NULL, PRIMARY KEY(entry,seq))");
      this.exec("CREATE TABLE IF NOT EXISTS alex_settings(scope TEXT PRIMARY KEY, value TEXT NOT NULL)");
      this.exec("CREATE TABLE IF NOT EXISTS alex_terms(scope TEXT, term TEXT, entry INTEGER, PRIMARY KEY(scope,term,entry))");
      this.exec("CREATE INDEX IF NOT EXISTS alex_term_id ON alex_terms(entry)");
      initialized.add(storage);
    }
    this.settings = JSON.parse(this.exec("SELECT value FROM alex_settings WHERE scope=?",scope)[0]?.value || "null") || {...defaults};
  }

  set(patch) {
    this.settings = {...this.settings,...patch};
    this.exec("INSERT OR REPLACE INTO alex_settings VALUES (?,?)",this.scope,JSON.stringify(this.settings));
  }

  // Only the current authorized view is eligible for a single initial import.
  enable(state) {
    this.storage.transactionSync(()=>{
      if (!this.settings.initialized) {
        const excluded = new Set(state.history.filter(m=>!cleanText(m.content)).map(turnOf));
        const rows = state.history.filter(m=>!excluded.has(turnOf(m)));
        this.append(rows,state.profileRevision,true);
        this.set({initialized:true,enabled:true,recall:true});
      } else this.set({enabled:true});
    });
  }

  append(messages,revision,legacy=false) {
    if (!legacy && !this.settings.enabled) return;
    for (const m of messages) {
      if (!cleanText(m.content)) continue;
      const key=keyOf(m), at=Number.isSafeInteger(m.at)?m.at:0;
      const turn=turnOf(m);
      const kind=m.kind || (m.type===3?"voice":m.type===2||m.content.startsWith("[Photo]")?"image":"text");
      const row=this.exec(`INSERT OR IGNORE INTO alex_archive
        (scope,msg,turn,at,day,platform,role,content,kind,legacy,status,quoted,attachment,clipped,links,recap,revision)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
        this.scope,key,turn,at,at?beijingDate(at):"",m.platform,m.role,m.content,kind,+legacy,
        legacy?"imported":m.status || (m.role==="user"?"received":"submitted"),+!!m.quoted,0,
        +!!m.clipped,JSON.stringify(m.noteLinks||[]),+!!m.recap,revision||"")[0];
      if (!row) continue;
      const file=m.file;
      if (typeof file==="string" && file.length<6*1024*1024 &&
          ((this.settings.images && /^data:image\/(jpeg|png|webp);base64,/.test(file)) ||
           (this.settings.audio && /^data:audio\/(wav|mpeg|mp4|ogg);base64,/.test(file)))) {
        const size=128*1024;
        for(let i=0;i<file.length;i+=size)this.exec("INSERT INTO alex_media VALUES (?,?,?)",row.id,i/size,file.slice(i,i+size));
        this.exec("UPDATE alex_archive SET attachment=1 WHERE id=?",row.id);
      }
      if (!m.recap && m.status!=="unconfirmed") {
        const tokens=Array.from(terms(m.content)).slice(0,128);
        if(tokens.length) this.exec("INSERT OR IGNORE INTO alex_terms SELECT ?,value,? FROM json_each(?)",this.scope,row.id,JSON.stringify(tokens));
      }
    }
  }

  attachment(id) {
    if(!Number.isSafeInteger(id))throw new RangeError();
    return this.exec("SELECT chunk FROM alex_media JOIN alex_archive ON id=entry WHERE scope=? AND id=? ORDER BY seq",
      this.scope,id).map(r=>r.chunk).join("");
  }

  filter(input={}) {
    const {q="",platform="",start="",end=""}=input;
    if (typeof q!=="string"||q.length>160||!["","WeChat","QQ"].includes(platform)||
        (start!==""&&!validDate(start))||(end!==""&&!validDate(end))||(start&&end&&start>end)) throw new RangeError();
    const parts=["scope=?"],args=[this.scope];
    if(q.trim()){parts.push("instr(lower(content), lower(?))>0");args.push(q.trim())}
    if(platform){parts.push("platform=?");args.push(platform)}
    if(start){parts.push("day>=?");args.push(start)}
    if(end){parts.push("day<>'' AND day<=?");args.push(end)}
    return {where:parts.join(" AND "),args};
  }

  list(input) {
    const {where,args}=this.filter(input);
    const {before=0,after=0,around=0}=input;
    if (![before,after,around].every(n=>Number.isSafeInteger(n)&&n>=0)) throw new RangeError();
    if(around){
      const half=(op,order)=>this.exec(`SELECT ${publicFields} FROM alex_archive WHERE scope=? AND id${op}? ORDER BY id ${order} LIMIT 26`,this.scope,around);
      const left=half("<=","DESC"),right=half(">","ASC");
      return {rows:left.reverse().concat(right),older:left.length===26,newer:right.length===26};
    }
    const page=this.exec(`SELECT ${publicFields} FROM alex_archive WHERE ${where}
      ${before?"AND id<?":after?"AND id>?":""} ORDER BY id ${after?"ASC":"DESC"} LIMIT ${maxPage+1}`,
      ...args,...(before||after?[before||after]:[]));
    const more=page.length>maxPage;
    if(more)page.pop();
    return {rows:after?page:page.reverse(),older:after?true:more,newer:after?more:!!before};
  }

  calendar(input) {
    const {where,args}=this.filter({...input,start:"",end:""});
    const bounds=this.exec("SELECT min(nullif(day,'')) first,max(day) last FROM alex_archive WHERE scope=?",this.scope)[0];
    const month=input.month||bounds.last?.slice(0,7)||beijingDate().slice(0,7);
    if(!validDate(month+"-01"))throw new RangeError();
    const days=this.exec(`SELECT day,count(*) total,substr(content,1,60) snippet,max(id) latest FROM alex_archive
      WHERE ${where} AND day BETWEEN ? AND ? GROUP BY day ORDER BY day DESC`,...args,month+"-01",month+"-31");
    return {...bounds,month,days};
  }

  recall(state,text,today,explicit) {
    if(!this.settings.recall||state.memoryOff)return state.history;
    const range=explicit&&requestedDates(text,today);
    if(range?.invalid)return state.history;
    const wx=/wechat|微信/i.test(text),qq=/\bqq\b/i.test(text);
    const {where,args}=this.filter({start:range?.start,end:range?.end,platform:explicit&&wx!==qq?(wx?"WeChat":"QQ"):""});
    const tokens=Array.from(terms(text)).filter(t=>!ignored.has(t)).slice(0,16);
    const select=(extra,params)=>this.exec(`SELECT turn FROM alex_archive WHERE ${where} AND recap=0 AND status<>'unconfirmed'
      AND (role='user' OR revision=?) ${extra} ORDER BY id DESC LIMIT 24`,...args,state.profileRevision||"",...params);
    // Limit the index lookup for each token. A common word must not bury a rare subject.
    const hits=[];
    for (const term of tokens) {
      hits.push(...select("AND id IN (SELECT entry FROM alex_terms WHERE scope=? AND term=? ORDER BY entry DESC LIMIT 32)",
        [this.scope,term]).slice(0,6));
    }
    if(explicit)hits.push(...select("",[]));
    if(!hits.length)return state.history;
    const ids=new Set(state.history.map(keyOf));
    const old=this.exec(`SELECT msg,at,platform,role,links,substr(content,1,800) content FROM alex_archive
      WHERE scope=? AND turn IN (SELECT value FROM json_each(?)) AND recap=0 AND status<>'unconfirmed'
      AND (role='user' OR revision=?) ORDER BY id LIMIT 200`,this.scope,JSON.stringify(hits.map(h=>h.turn)),state.profileRevision||"")
      .filter(m=>!ids.has(m.msg)).map(({links,...m})=>({...m,noteLinks:JSON.parse(links),at:m.at||undefined,archived:true}));
    return old.concat(state.history).sort((a,b)=>(a.at||0)-(b.at||0));
  }
}
