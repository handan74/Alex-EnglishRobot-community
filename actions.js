// Only a new, standalone owner text can authorize an action. Model output,
// transcripts, photos and the contents of quotes never enter this parser.
const hours = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const chineseHours = "零 一 二 三 四 五 六 七 八 九 十 十一 十二".split(" ");
const askTime = "What time should I check in each day? Try “Message me every day at 9 PM” (Beijing time).";

function dailyTime(request) {
  request = request.replace(/^(?:can|could|shall) we (talk|chat) /i, "let's $1 ");
  const en = /^(?:let's (?:talk|chat)|(?:talk|chat) (?:with|to) me|(?:message|text|remind|ping) me|check in (?:with|on) me|(?:set|change|move) (?:my |our |the )?daily (?:reminder|check-in|message|prompt)(?: time)?)(?: (every (?:day|evening|morning|night|afternoon)|daily))? (?:at|to|for) (\d{1,2}|[a-z]+)(?::(\d\d)| (thirty|fifteen|forty-five|o'clock))? *(a\.?m|p\.?m)?(?: (every (?:day|evening|morning|night|afternoon)|daily|in the morning|in the evening|at night))?(?: beijing time)?$/i.exec(request);
  const zh = /^(?:我们|咱们|请|以后|从现在起)?(?:把)?(?:每天|每日)(?:的)?(?:提醒|问候|聊天)?(?:时间)?(?:改到|设为|改成|定在)?(早上|上午|中午|下午|晚上)?([一二三四五六七八九十两零]+|\d{1,2})(?:[点时](半|\d{1,2}分?)?|[:：](\d\d))(?:来)?(?:提醒我|叫我|找我聊天|找我聊聊|和我聊聊|跟我聊天|发消息给我|给我发消息|打个招呼|聊天|聊聊|问候我)(?:吧|好吗|可以吗)?$/.exec(request);
  if (!en && !zh) {
    if (/^(?:let's (?:talk|chat)|(?:message|text|remind|ping) me|check in (?:with|on) me) (?:daily|every (?:day|morning|evening|night))$/i.test(request)) return { text: askTime };
    return;
  }
  if (en && !en[1] && !/^(?:every |daily$)/i.test(en[6] || "") && !/daily/i.test(request)) return;
  const hour = en ? en[2].toLowerCase() : zh[2].replace("两", "二");
  let h = /^\d+$/.test(hour) ? Number(hour) : (en ? hours : chineseHours).indexOf(hour);
  const m = en ? Number(en[3] || ({ thirty: 30, fifteen: 15, "forty-five": 45 })[en[4]?.toLowerCase()] || 0)
    : zh[3] === "半" ? 30 : Number(zh[3]?.replace("分", "") || zh[4] || 0);
  const period = en ? [en[1], en[5], en[6]].join(" ").toLowerCase() : zh[1] || "";
  const am = /a\.?m|morning|上午|早上/.test(period);
  const pm = /p\.?m|evening|night|afternoon|下午|晚上|中午/.test(period);
  if (h < 0 || h > 23 || m > 59 || (am && pm) || ((am || pm) && (h === 0 || h > 12)) ||
      (!am && !pm && h >= 1 && h <= 12 && !/^0\d$/.test(hour))) {
    return { text: askTime };
  }
  if (am || pm) h = h % 12 + (pm ? 12 : 0);
  return { command: "/time " + String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0"), daily: true };
}

function speech(request, original, quote, history) {
  // Route explicit requests before the chat model can guess which tools exist.
  // Only read delimited text or a short English phrase. Questions about setup stay in chat.
  const spoken=/^(?:send (?:me )?(?:an? )?(?:voice (?:note|message|memo)|audio (?:clip|message)|recording) (?:saying|that says|reading|of)|send (?:me )?(?:an? )?voice (?:note|message|memo)(?=[:：“"])|(?:say|read) (?:in|as|with) (?:an? |your )?(?:voice (?:note|message)|audio|voice)|(?:请)?(?:你)?(?:能不能|可以|能)?(?:给我|帮我)?(?:用语音(?:说|读|念|朗读)(?:一下|一遍)?|发(?:一?[条段个])?语音(?:说|读|念|朗读)(?:一下)?))\s*(?:[：:,，]\s*|\s+|(?=[“"])|(?<=[说读念下])(?=[A-Za-z]))(.+)$/i.exec(original);
  if(spoken){
    const words=spoken[1].trim().replace(/^["“](.+)["”][.?!。？！]?$/, "$1");
    if(!/^(?:it|that|this|yourself|something|anything)[.!?]*$/i.test(words)&&/^[a-z0-9]/i.test(words)&&!/(?:^|\s)(?:please|now|instead|again|for me|rather than|if|unless|without|about|of (?:that|it|this)|in (?:english|chinese)|to correct my pronunciation)[.!?]*$/i.test(words)&&
        !/\b(?:cancel|forget it|just kidding|do not send|don't send|never mind|not now|no need)\b/i.test(words))
      return {command:"/say "+words};
  }
  const named = /^(?:pronounce |send (?:me )?(?:an? )?(?:voice note|voice message|recording) (?:of |saying )?)([a-z][a-z'-]{1,44})$/i.exec(request)
    || /^(?:请)?(?:你)?(?:帮我|给我)?(?:读一下|念一下|示范一下|用语音读一下|发一段语音读一下)\s*([a-z][a-z'-]{1,44})(?:的发音)?$/i.exec(request);
  if (named && !/^(?:this|that|it|something|anything|again|please|now|yourself|aloud|out|not|nothing)$/i.test(named[1])) return {command:"/say "+named[1]};
  const demo=/^(?:send (?:me )?(?:a |an )?(?:voice (?:note|message)|recording|audio example)(?: (?:of (?:that|it|this)|to correct my pronunciation))?|(?:请)?(?:你)?(?:能不能|能|可以)?(?:纠正(?:一下)?我的发音[，, ]*)?(?:给我|帮我)?发(?:一?[段条个])?语音(?:示范(?:一下)?|纠正(?:一下)?我的发音)?(?:吗|吧)?)$/i.test(request);
  const simple=/^(?:(?:(?:send|leave|give|record) (?:me )?(?:an? |one )?(?:voice (?:note|message|memo)|audio (?:clip|message)|recording|audio)|(?:reply|respond|answer|talk|speak)(?: to me)? (?:in|by|with|using) (?:your |an? )?(?:voice(?: note| message)?|audio))(?: (?:please|now|to me|for me|in english|instead))?|(?:请)?(?:你)?(?:能不能|能|可以|可不可以)?(?:给我|帮我|跟我)?(?:发(?:送)?(?:一?[段条个])?(?:英文|英语)?语音(?:消息|信息|给我)?|用语音(?:回复|回|回答|跟我说)(?:一下|我|一句话)?)(?:吗|吧|呀|嘛|不|么)?)$/i.test(request);
  if (demo||simple) {
    const last=history.findLast(m=>m.role==="user");
    const phrase=quote ? quote.context?.text : last?.type===3 ? last.content : "";
    if(quote?.error)return {text:quote.error};
    if(!phrase&&!quote&&simple)return {command:"/say Hey, it’s good to hear from you! How’s your day going?"};
    if(!phrase||phrase.length>500||phrase.startsWith("/"))return {text:"What should I say? Quote a sentence or send /say followed by the words."};
    return {command:"/say "+phrase};
  }
  const explicit = /^(?:read|say|pronounce)(?: (?:this|the following)(?: sentence| text| phrase| word)?)?(?: (?:aloud|out loud))?(?: for me)?\s*[:：]\s*(.+)$/i.exec(original)
    || /^(?:read|say|pronounce) ["“](.+)["”](?: (?:aloud|out loud))?(?: for me)?$/i.exec(request)
    || /^read (.+?) (?:aloud|out loud)(?: for me)?$/i.exec(request)
    || /^(?:请)?(?:帮我|给我)?(?:朗读|读一下|念一下|读出来)(?:这句话|这段话)?[：:]\s*(.+)$/.exec(original);
  const target = /^(?:read|say|pronounce) (this|that|it|your last (?:message|reply)|the quoted)(?: sentence| text| phrase| word| message)?(?: (?:aloud|out loud))?(?: (?:to|for) me)?$/i.exec(request);
  const chinese = /^(?:请)?(?:帮我|给我|能不能|可以)?(?:朗读|读|念)(?:一下|一遍|出来)?(?:这句话|这段话|这段文字|这句|这条消息)?(?:吗)?$/.test(request);
  if (!explicit && !target && !chinese) return;
  let words = explicit?.[1].replace(/^["“]|["”]$/g, "").trim();
  if (target || chinese) {
    if (quote?.error) return { text: quote.error };
    const previous = history.at(-1);
    words = /^your last/i.test(target?.[1] || "") && previous?.role === "assistant" ? previous.content : quote?.context?.text;
  }
  if (!words) return { text: "Which sentence should I read? Quote it or send something like “Read this aloud: Good morning!”" };
  return { command: "/say " + words };
}

function drawing(request, quote) {
  request = request.replace(/^(?:请)?(?:帮我|给我)?(?:根据|按照|照着)(?:上面|这段|这个|这条|那段|引用的)(?:描述|话|文字|消息)?(画|绘制)(.+)$/, "$1$2，参考这段描述");
  const en = /^(?:(?:draw|paint|sketch|illustrate)(?: (?:me|for me))? |(?:generate|create|make|design)(?: me)? (?=(?:an? |another |my |your )?(?:new |custom )?(?:image|picture|drawing|illustration|avatar|portrait|profile picture)\b))(.+)$/i.exec(request);
  const zh = /^(?:请)?(?:你)?(?:可以|能不能|能)?(?:帮我|给我|为我|给自己)?(?:画|绘制|生成(?:一张|一个)(?=.*(?:图片|头像|插画|图像)))(?:一张|一个|一幅|张|个|幅)?(.+?)(?:吗|吧)?$/.exec(request);
  if (!en && !zh) return;
  let subject = (en || zh)[1].trim();
  if (/^(?:a |an |the )?(?:prompt|word|example sentence|blank|conclusion|distinction|line between|comparison|attention|lots|card|cards|something for me to translate)\b|^(?:up|on|from|with|using|in|without|for|like|if|when|or|and|anything|well|at all)\b|^(?:画吗|画|图吗|图|的|法|面|师|风|展|家|蛇添足|图提示词|提示词)/i.test(subject)) return;
  if (/[?？]|\b(?:prompt|instructions?|tutorial|cost|price|credits?|quota|instead of|without paying|if|whether|translate|translation|grammar|mean|means|for free|possible)\b|怎么|如何|多少钱|收费|提示词|教程|能否|不要画|意思|翻译|免费/i.test(subject)) return;
  const reference = /\b(?:it|this|that|the quote|the description|above|same|based on|using)\b|这|那|上面|刚才|引用|根据|按照/i.test(subject);
  const avatar = /\b(?:avatar|profile picture|portrait)\b|头像/i.test(subject);
  if (quote && (reference || avatar)) {
    if (quote.error) return { text: quote.error };
    if (quote.image) return { text: "I can draw from text. Ask me to describe the photo first, then quote that description and ask me to draw it." };
    if (!quote.context?.text) return { text: "I only got a preview. Could you paste the full description?" };
    return { command: "/draw ref " + (avatar ? "Create a profile portrait with the described features. " : "") + subject, useQuote: true };
  }
  if (reference && !/\b(?:this|that) (?:morning|evening)\b/i.test(subject)) {
    return { text: "Could you quote the description or tell me exactly what you'd like me to draw?" };
  }
  if (/^(?:an? |any )?(?:pictures?|images?|drawings?|illustrations?|something|one|stuff|cartoons?|portraits?|avatars?)(?: for me)?$/i.test(subject) ||
      /^(?:图|图片|张图|东西|画画|吗|一下)$/.test(subject)) return { text: "What would you like me to draw?" };
  if (/^(?:your (?:avatar|profile picture)|a (?:picture|photo) of yourself)(?: by yourself)?(?: now)?$/i.test(subject)) return;
  if (avatar && /yourself|your |自己|你的/i.test(subject)) {
    subject = "A new illustrated profile portrait of Alex, an orange cat with round glasses and a teal scarf. " + subject;
  }
  return { command: "/draw " + subject };
}

export function naturalAction(text, quote, history = []) {
  if (!text || text.startsWith("/") || /[\r\n]/.test(text)) return;
  if (!quote && /^(?:setting|profile)$/i.test(text.trim())) return { command: "/setting" };
  if (!quote && /^verify$/i.test(text.trim())) return { command: "/verify" };
  const original = text.trim().replace(/^(?:hey[ ,]+)?alex[，,！!：: ]+/i, "")
    .replace(/^(?:please )?(?:(?:can|could|would|will) you |would you mind |i'd like you to |i want you to )?(?:please )?/i, "")
    .replace(/\blet’s\b/i, "let's");
  const request = original.replace(/[, ]+please[?!.]*$/i, "").replace(/[?!.。！？]+$/, "").trim();
  if (!request) return;
  // A negation inside an explicitly delimited sentence can be part of the text to read.
  const reading = speech(request, original, quote, history);
  if (reading && /[:：]|["“].+["”]/.test(original)) return reading;
  if (/\b(?:cancel|just kidding|just asking|not now|no need|actually no|just testing|not really|unless|don't (?:save|remember|store)|do not (?:save|remember|store)|keep this private|off the record)\b|别记|不要记|不用|取消|算了|开玩笑|别画|别存|保密/i.test(request)) return;
  const media = reading || (!/\b(?:don't|don’t|do not|never|but|not|no)\b|不要/i.test(request) && drawing(request, quote));
  if (media) return media;
  if (quote) return;
  if (/^(?:who am i|(?:do you (?:still )?(?:remember|recognize|know) me|do you (?:still )?know who i am|how well do you know me|what(?:'s| is) your impression of me|what have you learned about me)|我是谁|你(?:还)?(?:认得|认识|记得|了解)我(?:吗|么|不)|你(?:还)?(?:知道|记得)我是谁(?:吗|么)?|你对我的印象(?:是什么|怎么样)|你觉得我是(?:个|一个)?什么样的人)$/i.test(request)) return { recall: true };
  if (/^(?:(?:open|edit|manage|show)(?: me)? (?:my (?:shared )?profile|(?:my )?settings)|(?:打开|编辑|管理|查看)(?:我的)?(?:设置|共享档案|共享资料|个人档案|个人资料))$/i.test(request)) return { command: "/setting" };
  if (/^(?:what (?:do you (?:remember|know)|can you recall|have you (?:saved|remembered)) about me|tell me what you (?:remember|know) about me|你(?:还)?(?:记得|知道|记住了)我(?:的)?(?:哪些事|什么|哪些信息)|你对我了解多少)$/i.test(request)) return { recall: true };
  if (/^(?:show (?:me )?(?:my |your )?(?:saved )?(?:memories|notes)|查看记忆|看看你的记忆)$/i.test(request)) return { command: "/memory" };
  if (/^remember (?:our|the|when|that time)\b/i.test(request) && asksAboutChat(request)) return { conversation: true };
  const note = /^(?:remember (?:that |this[:：] *)?|keep in mind that |make a note that |(?:请)?(?:你)?(?:帮我)?记住[，,:： ]*)(.+)$/i.exec(request);
  if (note && !/^(?:me|this|that|it|when|how|what|to|the time)\b|^(?:我吗|这个|那次|当时|之前)/i.test(note[1])) {
    return { command: "/remember " + note[1].trim() };
  }
  if (/^(?:(?:delete|clear|erase|forget|remove) (?:all (?:of )?)?(?:my |your |our )?(?:saved |long-term )?(?:memories|notes)|forget (?:everything|all)(?: (?:you know )?about me)?|(?:请)?(?:删除|清空|忘掉|忘记)(?:我的|你的|我们的)?(?:全部|所有)?(?:的)?(?:长期)?记忆)$/i.test(request)) return { command: "/forget all" };
  const forget = /^(?:(?:forget|delete|remove) (?:memory|note)(?: number)? #?|删除记忆第?)(\d+)条?$/i.exec(request);
  if (forget) return { command: "/forget " + forget[1] };
  if (/^(?:(?:clear|delete) (?:our |the )?(?:recent )?(?:chat|conversation)(?: history)?|清空(?:最近)?(?:对话|聊天记录))$/i.test(request)) return { command: "/clear" };
  if (/^(?:(?:pause|stop|turn off) (?:my |our |the )?daily (?:reminders?|messages?|prompts?|check-ins?)|(?:暂停|关闭)(?:每日|每天)?(?:提醒|问候))$/i.test(request)) return { command: "/pause" };
  if (/^(?:(?:resume|restart|turn on) (?:my |our |the )?daily (?:reminders?|messages?|prompts?|check-ins?)|(?:恢复|开启)(?:每日|每天)?(?:提醒|问候))$/i.test(request)) return { command: "/resume" };
  const daily = dailyTime(request);
  if (daily) return daily;
  if (asksAboutChat(request)) return { conversation: true };
}

// Conversation recall needs actual exchanges, not an inventory of preferences.
export function asksAboutChat(text) {
  if (/(?:聊|说|讨论|提|谈)(?:[过了的到些是]{0,4}(?:什么|啥|哪)|.{0,32}(?:吗|没有|没)$)|(?:找|查|看|回顾|总结|回忆).{0,30}(?:聊天|对话|消息|讨论)/.test(text) &&
      /(?:上|本|这)个?(?:周|星期|礼拜|月)|(?:近|过去).{1,5}(?:天|周|月)|(?:天|日|周|星期|月)(?:以|之)?前|\d{4}[-/年]|\d{1,2}月/.test(text)) return true;
  if (/\b(?:show|find|list|review|search|recap|summari[sz]e)\b.{0,60}\b(?:conversations?|chats?|messages?|discussions?)\b|\bwhat did (?:we|i|you) (?:discuss|talk about|chat about|say|mention)\b/i.test(text)) return true;
  return /\b(?:remember|recall|forgot|forget|see|read|access|retrieve|summari[sz]e|recap|continue|resume|pick up)\b.{0,80}\b(?:conversations?|chats?|messages?|talked|chatted|discussed|said|told|mentioned|asked|last time|yesterday|left off|history)\b|\b(?:what|where|when|which|did|have|were|do)\b.{0,60}\b(?:we|i|you)\b.{0,32}\b(?:talk(?:ed|ing)?|chat(?:ted|ting)?|discuss(?:ed|ing)?|said|say|tell|told|mentioned?|ask(?:ed)?|leave off|left off)\b.{0,40}(?:\b(?:about|before|earlier|yesterday|last|ago|already|previously|wechat|qq)\b|[?!.]*$)|\b(?:our|previous|last|earlier|past|recent)\s+(?:\w+\s+){0,2}(?:conversation|chat|messages?|discussion|chat history)\b|(?:记得|记不记得|记不记的|回忆|回顾|看看|查查|之前|以前|刚刚|刚才|昨天|前天|上次|上回|最近|聊过|说过|提过|聊到|谈过|聊了|讲过|聊的|聊天记录).{0,40}(?:聊|说|提|告诉|谈|讲|对话|消息|什么|啥|哪|记录)|(?:接着|继续).{0,10}聊|聊天记录/i.test(text);
}
