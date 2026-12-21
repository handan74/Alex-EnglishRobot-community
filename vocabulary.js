import { beijingDate } from "./profile.js";
import { importText, isWordRequest, wordAction, makeCards, photoList, readList, readPDF } from "./word-input.js";
import { downloadImage } from "./media.js";

const dayMs=86400000;
const dueAfter=(day,n)=>new Date(Date.parse(day)+n*dayMs).toISOString().slice(0,10);
const ready=new WeakSet();
const pageSize=30;

export class WordBook {
  constructor(archive) {
    this.a=archive;
    this.sql=(q,...args)=>archive.exec(q,archive.scope,...args);
    if(!ready.has(archive.storage)){
      archive.exec("CREATE TABLE IF NOT EXISTS alex_words(scope TEXT,word TEXT,card TEXT,level INTEGER DEFAULT 0,due TEXT,misses INTEGER DEFAULT 0,served TEXT,graded TEXT,PRIMARY KEY(scope,word))");
      archive.exec("CREATE INDEX IF NOT EXISTS alex_word_due ON alex_words(scope,due)");
      archive.exec("CREATE TABLE IF NOT EXISTS alex_study(scope TEXT,name TEXT,data TEXT,expires INTEGER,PRIMARY KEY(scope,name))");
      ready.add(archive.storage);
    }
  }
  get(key){
    const row=this.sql("SELECT data FROM alex_study WHERE scope=? AND name=? AND expires>?",key,Date.now())[0];
    return row && JSON.parse(row.data);
  }
  put(key,data,ttl=36500*dayMs){
    if(data==null)this.sql("DELETE FROM alex_study WHERE scope=? AND name=?",key);
    else this.sql("INSERT OR REPLACE INTO alex_study VALUES (?,?,?,?)",key,JSON.stringify(data),Date.now()+ttl);
  }
  clean(){
    this.sql("DELETE FROM alex_study WHERE scope=? AND expires<=?",Date.now());
  }
  add(words,today){
    return this.sql("INSERT OR IGNORE INTO alex_words(scope,word,due) SELECT ?,value,? FROM json_each(?) RETURNING word",today,JSON.stringify(words)).length;
  }
  stats(page=0){
    if(!Number.isSafeInteger(page)||page<0||page>100000)throw new RangeError();
    const {total,due}=this.a.exec("SELECT count(*) total,count(*) FILTER(WHERE due<=?) due FROM alex_words WHERE scope=?",beijingDate(),this.a.scope)[0];
    const rows=this.sql("SELECT word,due,level,misses,served FROM alex_words WHERE scope=? ORDER BY due,word LIMIT 30 OFFSET ?",page*30);
    return {total,due,rows,paused:!!this.get("paused")};
  }
  remove(word) {
    if(typeof word!=="string")throw new RangeError();
    this.sql("DELETE FROM alex_words WHERE scope=? AND word=?",word);
    this.put("quiz",null);
  }
  clear(){
    this.sql("DELETE FROM alex_words WHERE scope=?");
    this.sql("DELETE FROM alex_study WHERE scope=?");
  }
  preview(words,platform,page=0){
    if(!words.length)return "I couldn't find a word list. Try pasting one English word per line, or send a clear screenshot after saying “word list”.";
    if(words.length>2000)return "Please split this list into batches of up to 2,000 words.";
    const last=Math.ceil(words.length/pageSize);
    page=Math.min(page,last-1);
    const key="draft:"+platform;
    this.put(key,{words,page},15*60000);
    const view=words.slice(page*pageSize,(page+1)*pageSize);
    return "I found "+words.length+" unique headwords"+(last>1?" (page "+(page+1)+"/"+last+")":"")+".\n"+
      view.join(", ")+"\n"+(last>1?"Say “next page of words” to browse. ":"")+
      "Send “confirm import” to add the full list within 15 minutes, or “cancel import”. Existing progress stays intact.";
  }
  today(day){
    return this.sql("SELECT * FROM alex_words WHERE scope=? AND served=? ORDER BY rowid",day);
  }
  async lesson(day,env,review=false){
    if(this.get("paused"))return;
    let rows=this.today(day);
    if(!rows.length){
      if(review)return;
      // Keep due reviews first. Rotate unanswered words behind fresh ones, then
      // use the same order for the morning card, repeats and evening answers.
      rows=this.sql("SELECT * FROM alex_words WHERE rowid IN ("+
        "SELECT rowid FROM alex_words WHERE scope=? AND due<=? "+
        "ORDER BY (graded=served) IS TRUE DESC, (served IS NULL) DESC, "+
        "CASE WHEN served>due THEN served ELSE due END, misses DESC,rowid LIMIT 5) ORDER BY rowid",day);
    }
    if(!rows.length)return;
    const missing=rows.filter(r=>!r.card).map(r=>r.word);
    if(missing.length&&!review){
      try{
        const cards=await makeCards(env,missing);
        for(const r of rows)if(cards.has(r.word)){
          r.card=JSON.stringify(cards.get(r.word));
          this.a.exec("UPDATE alex_words SET card=? WHERE scope=? AND word=?",r.card,this.a.scope,r.word);
        }
      }catch{/* Keep the original headwords. Never invent a missing IPA or definition. */}
    }
    if(review){
      rows=rows.filter(r=>r.graded!==day);
      if(!rows.length)return;
      return this.quiz(day,rows);
    }
    const lines=rows.map((r,i)=>{
      const c=r.card&&JSON.parse(r.card);
      return (i+1)+". "+r.word+(c?" /"+c.ipa+"/ — "+c.meaning+"\n"+c.example:"");
    });
    return {text:"Today’s words\n"+lines.join("\n\n")+
      (rows.some(r=>!r.card)?"\nSome pronunciation cards aren't ready. Say “show today’s words” to try again.":"")+
      "\nTry /say followed by a word to hear it.",words:rows.map(r=>r.word)};
  }
  quiz(day,rows){
    const cards=rows.map(r=>({word:r.word,...(r.card?JSON.parse(r.card):{})}));
    const recall=cards.some(c=>!c.example);
    const lines=cards.map((c,i)=>{
      const clue=recall?c.word:c.example.replace(new RegExp("\\b"+c.word+"\\b","gi"),"____");
      return (i+1)+". "+clue;
    });
    const title=recall?"Quick review — can you recall the meaning of each word?":"Quick review — can you fill in the gaps?";
    const hint=recall?"Tell me which you missed, like “missed 1”, or say “got them all”.":"Reply with “my answers:” followed by your answers in order, or say “show answers” to check yourself.";
    return {text:title+"\n"+lines.join("\n")+"\n"+hint,quiz:{day,words:cards.map(c=>c.word)}};
  }
  delivered(day,lesson){
    if(lesson.words)this.a.exec("UPDATE alex_words SET served=? WHERE scope=? AND word IN (SELECT value FROM json_each(?))",day,this.a.scope,JSON.stringify(lesson.words));
    if(lesson.quiz)this.put("quiz",lesson.quiz,dayMs);
  }
  grade(day,request){
    const quiz=this.get("quiz");
    if(!quiz||quiz.day!==day)return "Say “review my words” to start today’s review.";
    const list=this.today(day);
    const rows=quiz.words.map(w=>list.find(r=>r.word===w));
    if(rows.some(r=>!r))return "The list has changed. Say “review my words” to refresh it.";
    const answers=()=>rows.map((r,i)=>{
      const c=r.card&&JSON.parse(r.card);
      return (i+1)+". "+r.word+(c?" /"+c.ipa+"/ — "+c.meaning:"");
    }).join("\n");
    if(request==="answers")return answers()+(rows.some(r=>r.graded===day)?"":"\nWhich did you miss? Try “missed 1” or “got them all”.");
    if(rows.some(r=>r.graded===day))return "I’ve already counted this review today.";
    let missed;
    if(request==="all")missed=[];
    else if(request==="none")missed=quiz.words;
    else if(request.startsWith("check ")){
      const submitted=request.slice(6).toLowerCase().replace(/’/g,"'").replace(/(?:^|[\s,，;；])\d+[.)、:：]\s*/g," ").split(/[\s,，;；]+/).filter(Boolean);
      if(submitted.length!==rows.length||submitted.some(s=>!/^([a-z'-]+|\?|_+)$/.test(s))||rows.some(r=>!r.card))return "Send one answer per gap in order, or say “show answers”.";
      missed=quiz.words.filter((w,i)=>submitted[i]!==w);
    }else{
      const nums=request.split(/[\s,，]+/).filter(Boolean).map(Number);
      if(!nums.length||nums.some(n=>!Number.isInteger(n)||n<1||n>rows.length))return "Use the question numbers you missed, like “missed 2”.";
      missed=quiz.words.filter((w,i)=>nums.includes(i+1));
    }
    this.a.storage.transactionSync(()=>{
      for(const r of rows){
        const fail=missed.includes(r.word);
        const level=fail?0:Math.min(6,r.level+1);
        const due=dueAfter(day,[1,2,4,7,14,30,60][level]);
        this.a.exec("UPDATE alex_words SET level=?,due=?,misses=misses+?,graded=? WHERE scope=? AND word=?",
          level,due,+fail,day,this.a.scope,r.word);
      }
    });
    return missed.length?"Let’s revisit "+missed.join(", ")+" tomorrow."+(missed.length<rows.length?" The others can wait a little longer.":"")+"\n"+answers():
      "Nice! I’ll give these words a longer break before we try them again.";
  }
}

const unavailable="Your word book is unavailable. Open /setting to check your linked account and memory settings.";
const help="Send your word list, a screenshot or a vocabulary PDF here within 10 minutes. I’ll show a preview before saving anything.";

export async function wordCommand(chat,state,input,text,day,id) {
  if(input.voice||input.parts||input.quote)return;
  const line=(input.fullText||text||"").trim();
  const archive=chat.journal?.views.get(state)?.archive;
  const draftSide=state.shared||chat.journal?.profiles?.single?"shared":state.platform;
  let key="draft:"+draftSide;
  const explicit=isWordRequest(line);
  const paste=importText(line);
  const armed=state.wordImportUntil>Date.now();
  const plain=!input.image&&!input.pdf;
  if(!explicit&&paste===undefined&&!input.pdf&&!armed)return;
  if(armed){
    delete state.wordImportUntil;
    if(plain&&!explicit&&paste===undefined){
      if(/^(?:\/|setting$|profile$|verify$)/i.test(line)||/[?？!！。]/.test(line))return;
      if(!/^[a-z][a-z'-]*$/i.test(line)&&!/[,\n，、;；]/.test(line))return;
    }
  }
  if(!archive||state.memoryOff||input.noStore)return {text:unavailable};
  if(input.clipped)return {text:"Please split the list into smaller messages. I didn't import a partial list."};
  const book=new WordBook(archive);
  book.clean();
  // An older release may have left separate previews in this same authorized space.
  // Never guess which of two outstanding lists should be confirmed.
  if(state.shared&&!book.get(key)){
    const previous=["draft:WeChat","draft:QQ"].filter(k=>book.get(k));
    if(previous.length===1)key=previous[0];
    else if(previous.length===2)key="draft:"+state.platform;
  }
  const op=wordAction(line)||line.match(/^\/words\s+([\s\S]+)$/i)?.[1]?.toLowerCase();
  if(plain&&op){
    if(op==="cancel"){book.put(key,null);return {text:"Import cancelled."}}
    if(op==="confirm"||op==="next"){
      const draft=book.get(key);
      if(!draft)return {text:"There's no current preview here. Say “word list” and then send your list."};
      if(op==="next")return {text:book.preview(draft.words,key.slice(6),(draft.page+1)%Math.ceil(draft.words.length/pageSize))};
      const added=book.add(draft.words,day);
      book.put(key,null);
      return {text:"Added "+added+" new words. "+(draft.words.length-added)+" already in your book. Say “show today’s words” to start now or “show my tasks” to check your schedule."};
    }
    if(op==="list"){
      const status=book.stats();
      return {text:status.total+" words, "+status.due+" due. "+(status.paused?"Daily practice paused. ":"")+
        status.rows.map(x=>x.word).join(", ")+"\nManage the full list in /setting."};
    }
    if(op==="today"||op==="quiz"){
      if(book.get("paused"))return {text:"Your word book is paused. You can resume it in /setting."};
      const lesson=await book.lesson(day,chat.env,op==="quiz");
      if(!lesson)return {text:op==="quiz"?"No words left to review today. Try “show today’s words”.":"Nothing due right now. Say “word list” to import your own difficult words."};
      return {text:lesson.text,study:{day,words:lesson.words,quiz:lesson.quiz}};
    }
    if(/^(?:answers|all|none|missed [\d,， ]+|check [\s\S]+)$/i.test(op)){
      if(!line.startsWith("/")&&book.get("quiz")?.day!==day&&!/^(查看生词答案|生词答案|复习答案)/.test(line))return;
      return {text:book.grade(day,op.replace(/^missed /,""))};
    }
    if(line.startsWith("/")&&!/^add(?:\s|$)/i.test(op))return {text:help};
  }
  if(draftSide==="shared"&&book.get(key))return {text:"Another preview is still open. Say “next page of words” to review it or “cancel import” before sending another list."};
  if(plain&&paste===""){
    book.put(key,null);
    state.wordImportUntil=Date.now()+600000;
    return {text:help};
  }
  if(armed&&plain&&line.startsWith("/")&&paste===undefined)return;
  book.put(key,null);
  if(input.image){
    if(state.visionOff)return {text:"Photo analysis is off. Turn it on in /setting or paste the words."};
    await chat.markMediaPending(state,id);
    const image=await (chat.download||downloadImage)(input.image);
    return {text:book.preview(await photoList(chat.env,image),draftSide)};
  }
  if(input.pdf){
    if(!armed&&paste===undefined&&!/生词|单词|词汇|vocab|word.?list/i.test(input.pdf.file_name||"")){
      return {text:"If this PDF is a word list, say “word list” first and then resend the file."};
    }
    await chat.markMediaPending(state,id);
    const words=await readPDF(chat.env,input,chat.downloadPDF);
    return {text:book.preview(words,draftSide)};
  }
  if(paste!==undefined||armed)return {text:book.preview(readList(paste??line),draftSide)};
}
