// Work on Beijing calendar dates as UTC midnights. The host time zone never
// enters date arithmetic. Both ends of every returned interval are inclusive.
const day = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const single = date => ({ start: date, end: date });
const days = "monday tuesday wednesday thursday friday saturday sunday".split(" ");
const numbers = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
function count(word) {
  if (/^\d+$/.test(word)) return Number(word);
  if (word === "a" || word === "an") return 1;
  if (numbers.includes(word)) return numbers.indexOf(word);
  const digit = s => "零一二三四五六七八九".indexOf(s.replace("两", "二"));
  const [tens, ones] = word.split("十");
  return ones === undefined ? digit(word) : (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
}

export function requestedDates(text, today) {
  const s = text.toLowerCase();
  const now = Date.parse(today);
  const dateAt = offset => iso(now + offset * day);
  const exact = [...s.matchAll(/(?<!\d)(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})(?!\d)/g)];
  if (exact.length) {
    const dates = exact.map(([, y, m, d]) => [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-"));
    if (dates.some(d => !Number.isFinite(Date.parse(d)) || iso(Date.parse(d)) !== d)) return { invalid: true };
    if (dates.length === 1) return single(dates[0]);
    const between = s.slice(exact[0].index + exact[0][0].length, exact[1].index);
    if (dates.length !== 2 || dates[0] > dates[1] || !/^(?:日|号)?\s*(?:到|至|[-~–—]|to|through)\s*$/.test(between)) return { invalid: true };
    return { start: dates[0], end: dates[1] };
  }
  if (/day before yesterday|前天|前晚/.test(s)) return single(dateAt(-2));
  if (/\byesterday\b|\blast night\b|昨天|昨晚|昨日/.test(s)) return single(dateAt(-1));
  if (/\btoday\b|今天|今日|今晚/.test(s)) return single(today);

  const ago = /\b(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(days?|weeks?)\s+ago\b/.exec(s)
    || /(\d+|[一二两三四五六七八九十]{1,3})\s*(天|日|个?星期|周)(?:以|之)?前/.exec(s);
  const rolling = /\b(?:last|past|recent)\s+(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(days?|weeks?|months?)\b/.exec(s)
    || /(?:最近|过去|近)\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(天|日|个?星期|周|个?月)/.exec(s);
  if (ago || rolling) {
    const [, amount, unit] = ago || rolling;
    const n = count(amount);
    const length = n * (/month|月/.test(unit) ? 30 : /week|周|星期/.test(unit) ? 7 : 1);
    if (!Number.isInteger(length) || length < 1 || length > 36500) return { invalid: true };
    return ago ? single(dateAt(-length)) : { start: dateAt(1 - length), end: today };
  }

  // A named month or "two months ago" means the calendar month in Beijing.
  const earlier = /\b(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) months? ago\b/.exec(s)
    || /(\d+|[一二两三四五六七八九十]{1,3})个?月(?:以|之)?前/.exec(s);
  const names = "january february march april may june july august september october november december".split(" ");
  const named = /\b(?:in|from|during|back in) (january|february|march|april|may|june|july|august|september|october|november|december)\b(?: (\d{4}))?/.exec(s);
  const chinese = /(?:(\d{4})年)?(?<!\d)(\d{1,2})月(?!\d|前|以前|之前)/.exec(s);
  if (earlier || named || chinese) {
    const [y,m] = today.split("-").map(Number);
    const delta = earlier ? count(earlier[1]) : 0;
    const month = earlier ? m-delta : named ? names.indexOf(named[1])+1 : Number(chinese[2]);
    const year = Number(named?.[2] || chinese?.[1] || (month>m ? y-1 : y));
    if (earlier ? delta<1 || delta>1200 : month<1 || month>12) return {invalid:true};
    return {start:iso(Date.UTC(year,month-1,1)),end:iso(Math.min(Date.UTC(year,month,0),now))};
  }

  const weekday = (new Date(now).getUTCDay() + 6) % 7;
  if (/上个?周末|\b(?:last|previous) weekend\b/.test(s)) {
    return { start: dateAt(-weekday - 2), end: dateAt(-weekday - 1) };
  }
  const week = /(上上|上|这|本)个?(?:星期|礼拜|周)([一二三四五六日天1-7])?/.exec(s);
  if (week) {
    const monday = -weekday - (week[1] === "上上" ? 14 : week[1] === "上" ? 7 : 0);
    if (week[2]) {
      const index = "一二三四五六日".indexOf(week[2].replace("天", "日"));
      return single(dateAt(monday + (index < 0 ? Number(week[2]) - 1 : index)));
    }
    return { start: dateAt(monday), end: dateAt(Math.min(0, monday + 6)) };
  }
  const namedDay = /\b(last|this|previous) (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.exec(s);
  if (namedDay) {
    const offset = days.indexOf(namedDay[2]) - weekday;
    return single(dateAt(offset - (namedDay[1] !== "this" && offset >= 0 ? 7 : 0)));
  }
  if (/\b(?:last|previous|this) week\b/.test(s)) {
    const monday = -weekday - (/\bthis week\b/.test(s) ? 0 : 7);
    return { start: dateAt(monday), end: dateAt(Math.min(0, monday + 6)) };
  }
  if (/\b(?:last|previous|this) month\b|[上本这]个?月/.test(s)) {
    const [year, month] = today.split("-").map(Number);
    const first = Date.UTC(year, month - 1, 1);
    return /this month|[这本]个?月/.test(s) ? { start: iso(first), end: today } :
      { start: iso(Date.UTC(year, month - 2, 1)), end: iso(first - day) };
  }
  if (/\bpast (week|month)\b/.test(s)) return { start: dateAt(s.includes("past week") ? -6 : -29), end: today };
}
