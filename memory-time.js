// Dates refer to the Beijing day of the original message, even after a retry.
const day = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const weekdays = "monday tuesday wednesday thursday friday saturday sunday".split(" ");
const months = "january february march april may june july august september october november december".split(" ");

export function planWindow(quote, date) {
  if (!Number.isFinite(Date.parse(date))) return;
  const now = Date.parse(date);
  const [year, month] = date.split("-").map(Number);
  const text = quote.toLowerCase();
  const single = ms => ({ start:iso(ms), end:iso(ms) });
  function calendar(y, m, d) {
    const time = Date.UTC(y, m-1, d);
    if (new Date(time).getUTCMonth() === m-1 && new Date(time).getUTCDate() === d) return single(time);
  }
  function monthWindow(m) {
    return {start:iso(Date.UTC(year,m-1,1)),end:iso(Date.UTC(year,m,0))};
  }
  // Prefer the destination of an explicit reschedule over the old date.
  const target = text.split(/改到|改成|推迟到|提前到|挪到|(?:moved|postponed|rescheduled|pushed back) (?:it )?(?:to|until|for) /).at(-1);
  const exact = /(?<!\d)(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?(?!\d)/.exec(target);
  const named = /\b(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})(?:st|nd|rd|th)?\b(?:,? (\d{4}))?/.exec(target);
  if (exact || named) {
    const m = exact ? Number(exact[2]) : months.indexOf(named[1])+1;
    const d = Number(exact ? exact[3] : named[2]);
    const y = exact ? exact[1] : named[3];
    const candidate = calendar(Number(y || year),m,d);
    if (!y && candidate && candidate.end < date) return calendar(year+1,m,d);
    return candidate;
  }
  const relative = /(下下|下|本|这)个?月(?:的?(\d{1,2})[号日])?|\b(next|this) month\b(?: on (?:the )?(\d{1,2})(?:st|nd|rd|th)?)?/.exec(target);
  if (relative) {
    const m = month + (relative[1]==="下下" ? 2 : relative[1]==="下" || relative[3]==="next" ? 1 : 0);
    const d = relative[2] || relative[4];
    return d ? calendar(year+Math.floor((m-1)/12),(m-1)%12+1,Number(d)) : monthWindow(m);
  }
  const week = /(下下|下|本|这)个?(?:星期|礼拜|周)([一二三四五六日天末])?|\b(next|this) (monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|week)\b/.exec(target);
  if (week) {
    const monday = now + (week[1]==="下下" ? 14 : week[1]==="下" || week[3]==="next" ? 7 : 0)*day - ((new Date(now).getUTCDay()+6)%7)*day;
    const offset = week[2] ? "一二三四五六日".indexOf(week[2].replace("天","日")) : weekdays.indexOf(week[4]);
    if (offset>=0) return single(monday+offset*day);
    return { start:iso(monday+((week[2]==="末" || week[4]==="weekend") ? 5 : 0)*day), end:iso(monday+6*day) };
  }
  const later = /(\d{1,2})个?月后|\bin (\d{1,2}|one|two|three|four|five|six) months?\b/.exec(target);
  if (later) {
    const amount = Number(later[1] || later[2]) || "zero one two three four five six".split(" ").indexOf(later[2]);
    if (amount>0) return monthWindow(month+amount);
  }
  const inDays = /(\d{1,3})天后|\bin (\d{1,3}) days?\b/.exec(target);
  if (inDays) return single(now+Number(inDays[1]||inDays[2])*day);
  if (/后天|day after tomorrow/.test(target)) return single(now+2*day);
  if (/明天|明早|明晚|\btomorrow\b/.test(target)) return single(now+day);
  if (/今天|今晚|\b(?:today|tonight)\b/.test(target)) return single(now);
}

export const moodPattern = /心情(?:很|有点|特别|不太|真)?(?:差|坏|不好|低落|糟|好|不错)|(?:我|今天|有点)(?:很|特别|有点|好|挺)?(?:难过|沮丧|开心|烦躁|失落|疲惫|紧张)|\b(?:i feel|i['’]m|i am|i['’]m feeling|i am feeling) (?:a (?:bit|little) |really |so |pretty |very )?(?:sad|happy|down|stressed|nervous|upset|exhausted|overwhelmed|tired|in a (?:good|bad) mood)\b/i;
export const temporary = /最近|这阵子|这几天|暂时|目前|这段时间|\b(?:lately|recently|these days|for now|at the moment|right now|for the time being)\b/i;
export const corrected = /说错|记错|弄错|搞错|更正|从来没|从没|\b(?:i was wrong|i misspoke|i meant|i got that wrong|i never|correction)\b/i;

export function timing(kind, quote, date) {
  if (!Number.isFinite(Date.parse(date))) return {};
  const after = days => iso(Date.parse(date) + days*day);
  if (kind === "mood") return {expires:after(3)};
  if (kind === "temporary") return {expires:after(14)};
  if (kind !== "plan") return {};
  const window = planWindow(quote, date);
  if (!window || window.end < date) return {expires:after(14)};
  return {...window, expires:iso(Date.parse(window.end)+4*day)};
}
