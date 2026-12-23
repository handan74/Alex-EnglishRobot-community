// Deterministic shortcuts for unambiguous instructions. Model-proposed
// operations use a separate, expiring confirmation in assistant.js.
export function assistantCue(text){
  if(/^\s*\/|假设|假如|举例|开玩笑|翻译|怎么说|不要|别帮|不用|算了|\b(?:translate|translation|example|pretend|hypothetically|don't|do not|never|just kidding)\b/i.test(text))return false;
  if(/(?:提醒|任务|简报|追踪).{0,12}(?:取消|改到|改为|改成|改期|推迟|提前)/.test(text))return true;
  return /搜一?下|搜搜|搜索|联网查|帮我查|查一下|查查|调研|跟踪|追踪|留意|关注一下|帮我关注|帮我盯|简报|最新(?:消息|进展|新闻|动态|资讯)|有.{0,6}新消息.{0,8}告诉我|(?:取消|修改|调整|查看|哪些|安排|设置).{0,15}(?:任务|提醒|追踪|订阅)|\b(?:search (?:for|the web|online)|look up|research (?:the|this|how|what)|track (?:the|new|any)|keep (?:an eye on|track of|me posted)|news about|latest (?:news|updates?|developments?)|briefing|news digest|monitor (?:the|new)|(?:schedule|change|move|cancel|reschedule|list|stop|show) .{0,32}(?:reminder|task|tracking|briefing)s?)\b/i.test(text);
}
const weekdays=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
const zhHours="零 一 二 三 四 五 六 七 八 九 十 十一 十二".split(" ");
const enHours="zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const clock="(?:早上|上午|下午|晚上|中午|凌晨)?(?:[零一二三四五六七八九十两]{1,3}|\\d{1,2}|"+enHours.join("|")+")(?:[:：]\\d\\d|[点时](?:半|\\d{1,2}分?)?)? *(?:am|pm)?";
const days="(?:today|tomorrow|daily|every (?:day|morning|evening|night|"+weekdays.join("|")+")|每天|每日|今天|明天|后天|每(?:周|星期)[一二三四五六日天]|20\\d\\d-\\d\\d-\\d\\d)";
const dateTime="("+days+") *(?:at +)?("+clock+")";
const relative="(?:in (\\d+) (minutes?|hours?)|(\\d+|[一二三四五六七八九十两]{1,3})(分钟|小时)后)";
function amount(value){
  if(/^\d+$/.test(value))return Number(value);
  const parts=value.replace("两","二").split("十");
  if(parts.length===1)return zhHours.indexOf(parts[0]);
  if(parts.length!==2||parts.some(p=>p.length>1))return 0;
  return (parts[0]?zhHours.indexOf(parts[0]):1)*10+(parts[1]?zhHours.indexOf(parts[1]):0);
}
const ambiguous={op:"clarify"};
const pad=n=>String(n).padStart(2,"0");

function timeOf(value,when=""){
  const m=/^(早上|上午|下午|晚上|中午|凌晨)?([零一二三四五六七八九十两]+|\d{1,2}|[a-z]+?)(?:[:：](\d\d)|[点时](半|\d{1,2}分?)?)? *(am|pm)?$/.exec(value.trim());
  if(!m)return;
  const h=m[2].replace("两","二");
  let hour=/^\d+$/.test(h)?Number(h):Math.max(zhHours.indexOf(h),enHours.indexOf(h));
  const minute=m[4]==="半"?30:Number(m[3]||m[4]?.replace("分","")||0);
  const prefix=when+(m[1]||"")+(m[5]||"");
  const am=/morning|早上|上午|凌晨|am/.test(prefix),pm=/night|evening|晚上|下午|中午|pm/.test(prefix);
  if(hour<0||hour>23||minute>59||am&&pm)return;
  if(am||pm){
    if(!hour||hour>12)return;
    hour=hour%12+(pm?12:0);
  }else if(hour>0&&hour<=12&&!/^\d\d[:：]/.test(value))return;
  return pad(hour)+":"+pad(minute);
}

function schedule(when,clockText){
  const time=timeOf(clockText,when);
  if(!time)return;
  if(/^(?:every (?:day|morning|night|evening)|daily|每天|每日)$/.test(when))return {time,repeat:1};
  const weekday=weekdays.findIndex(d=>when==="every "+d);
  if(weekday>=0||/^每/.test(when))return {time,repeat:7,weekday:weekday>=0?weekday:"日一二三四五六".indexOf(when.at(-1).replace("天","日"))};
  return {time,repeat:0,day:when};
}

function vocabulary(s){
  const parts=s.replace(/^每早/,"每天早上").replace(/^每晚/,"每天晚上")
    .replace(/^(?:请|帮我|你能不能|你可以|以后|从今天起)+/,"").replace(/[吧吗]$/,"")
    .split(/ *[，,、] *| +and +|然后/);
  if(parts.length>2||!/(?:单词|词汇|生词|words|vocab)/.test(s))return;
  const slots=[];
  for(const [i,part] of parts.entries()){
    const zh=new RegExp("^((?:每天|每日|每)?(?:早上|上午|晚上|下午|早|晚)?)("+clock+")(?:来)?(?:请)?(?:给我|帮我|提醒我|叫我)?(发送|推送|发|学|学习|背|复习|考考我|测验)(?:一下)?(?:我|我的)?(?:今天的|生词本里的|考研)?(词汇|单词|生词)?$").exec(part);
    const en=new RegExp("^(send me|teach me|quiz me|review)(?: (?:my |today's |the )?(?:vocabulary|vocab|words|new words))? (every morning|every evening|every day|daily)? *(?:at )?("+clock+")$").exec(part);
    if(!zh&&!en)return;
    if(zh&&(!i&&!zh[4]||!i&&!zh[1].startsWith("每"))||en&&!i&&!en[2])return;
    const time=zh?timeOf(zh[2],zh[1].replace(/早$/,"早上").replace(/晚$/,"晚上")):timeOf(en[3],en[2]);
    const kind=/复习|考考|测验|quiz|review/.test(zh?.[3]||en?.[1])?"review":"words";
    if(!time||(kind==="words")!==(time<"12:00")||slots.some(j=>j.kind===kind))return ambiguous;
    slots.push({kind,time,repeat:1});
  }
  return {op:"study",slots};
}

export function taskRequest(text){
  if(!text||text.length>400||/[\r\n]/.test(text))return;
  const raw=text.trim().replace(/^(?:hey[ ,]+)?alex[，,！!：: ]+/i,"")
    .replace(/^(?:please |(?:can|could|would|will) you (?:please )?|请你|请|麻烦你|麻烦)/i,"")
    .replace(/^(?:帮我)?(?:安排|设置)(?:一个)?(?:定时)?(?:任务|提醒)?[，,：: ]*(?=每|今天|明天|后天)/,"")
    .replace(/^(?=(?:早上|上午|下午|晚上|中午|凌晨).{1,10}提醒我)/,"今天")
    .replace(/[。.!！?？]+$/,"").trim();
  const s=raw.toLowerCase();
  if(/^(?:(?:你|今天|早上|晚上|怎么|为什么|还|又|没|有|给我|发|送|的|复习|推送|按时|单词|词汇|生词){3,}|why (?:haven't|didn't) you (?:send|give) me (?:my |today's )?(?:words|vocabulary)(?: today)?)$/.test(s)&&/没|why/.test(s)&&/词|words|vocabulary/.test(s))return {op:"list"};
  if(/^(?:\/tasks?|(?:show|list)(?: me)? (?:my )?(?:tasks|reminders)|what (?:are my (?:tasks|reminders)|(?:tasks|reminders) do i have)|(?:查看|看看|列出)(?:我的)?(?:任务|提醒|定时任务)(?:列表)?|我有哪些(?:定时)?(?:任务|提醒))$/.test(s))return {op:"list"};
  const page=/^(?:\/tasks |show (?:my )?tasks page |查看(?:我的)?任务第)(\d{1,4})(?:页)?$/.exec(s);
  if(page)return {op:"list",page:Number(page[1])};
  const cancel=/^(?:(?:\/task cancel|cancel (?:task|reminder)) #?|取消(?:任务|提醒) *#?)(\d{1,8})$/.exec(s);
  if(cancel)return {op:"cancel",id:Number(cancel[1])};
  const move=/^(?:(?:\/task move|(?:move|reschedule) (?:task|reminder)) #?|把?(?:任务|提醒) *#?)(\d{1,8})(?: +(?:to )?| *(?:改到|改成|改为) *)(.+)$/.exec(s);
  if(move){
    const full=new RegExp("^"+dateTime+"$").exec(move[2]);
    const plan=full?schedule(full[1],full[2]):{time:timeOf(move[2])};
    return plan?.time?{op:"move",id:Number(move[1]),plan}:ambiguous;
  }
  const lesson=/^\/words schedule (\d\d:\d\d) (\d\d:\d\d)$/.exec(s);
  if(lesson){
    if(!timeOf(lesson[1])||!timeOf(lesson[2])||lesson[1]>="12:00"||lesson[2]<"12:00")return ambiguous;
    return {op:"study",slots:[{kind:"words",time:lesson[1],repeat:1},{kind:"review",time:lesson[2],repeat:1}]};
  }
  if(/^(?:\/task[s]?\b|\/words schedule\b)/.test(s))return ambiguous;
  if(/\b(?:if|unless|instead|translate|translation|example|pretend|don't|not|never|cancel|just kidding)\b|假如|假设|如果|翻译|举例|怎么说|不要|取消|算了|开玩笑|别记|别存|[“”"「」]/.test(s))return;
  const study=vocabulary(s.replace(/^从今天开始(?=每天)/,""));
  if(study)return study;
  const zh=new RegExp("^(?:帮我)?"+dateTime+" *提醒我 *(.+)$","i").exec(raw)
    ||new RegExp("^(?:帮我)?提醒我 *"+dateTime+" *([^0-9:： ].*)$","i").exec(raw);
  const en=new RegExp("^remind me "+dateTime+" (?:to )?(.+)$","i").exec(raw)
    || new RegExp("^"+dateTime+"[, ]+remind me (?:to )?(.+)$","i").exec(raw);
  const tail=new RegExp("^remind me to (.+?) "+dateTime+"$","i").exec(raw);
  const reversed=new RegExp("^remind me at ("+clock+") ("+days+") to (.+)$","i").exec(raw);
  const rel=new RegExp("^(?:remind me |提醒我)"+relative+" *(?:to )?(.+)$","i").exec(raw)
    ||new RegExp("^(?:帮我)?"+relative+" *提醒我(.+)$","i").exec(raw);
  let plan,label;
  if(reversed){
    plan=schedule(reversed[2].toLowerCase(),reversed[1].toLowerCase());
    label=reversed[3];
  }else if(zh||en||tail){
    const [,day,time,what]=tail?[null,tail[2],tail[3],tail[1]]:zh||en;
    plan=schedule(day.toLowerCase(),time.toLowerCase());
    label=what;
  }else if(rel&&/提醒我|remind me/i.test(raw)){
    const mins=amount(rel[1]||rel[3])*(/hour|小时/i.test(rel[2]||rel[4])?60:1);
    if(mins>0&&mins<=525600)plan={inMinutes:mins,repeat:0};
    label=rel[5];
  }else if(/^(?:remind me (?:to |in |at |tomorrow |today |every |daily )|提醒我(?:明天|今天|后天|每天|每周)|(?:每天|每日|每晚|每早).*(?:生词|词汇|单词|提醒我)|(?:send me|quiz me).*(?:words|vocab).*every|(?:明天|今天|每周|后天).*提醒我)/.test(s))return ambiguous;
  else return;
  if(!plan||!label?.trim()||label.length>120||/[，,。！？；;]|\b(?:tomorrow|every|at \d|daily|am|pm)\b|^(?:点|时|半)|(?:早上|晚上|明天|每天|提醒我|然后)/i.test(label))return ambiguous;
  return {op:"add",plan,label:label.trim()};
}
