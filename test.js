import test from "node:test";
import assert from "node:assert/strict";
import { EnglishChat, due, generate } from "./worker.js";
import { listModels } from "./models.js";
const defaultBase="https://model.invalid/v1", defaultModel="chat-example";
import { trustedOrigin } from "./wechat.js";
import { requestedDates } from "./recall-date.js";
import { planWindow } from "./memory-time.js";
import { chatContext, chatMoment, shapeReply, replyGuidance, collectDelay, bubbleDelay } from "./dialogue.js";
import { relatedMessages } from "./forget.js";
import { naturalAction } from "./actions.js";
import { expirePlans, memoryCommand, parseChat, saveNote, memoryContext } from "./memory.js";

const now = Date.parse("2026-12-15T13:01:00Z");
test("Compatible model discovery, chat and rejected token", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    if (options.headers.Authorization === "Bearer invalid") return new Response(null, { status: 401 });
    assert.equal(options.headers.Authorization, "Bearer dummy");
    if (url.endsWith("/models")) {
      return Response.json({ data: ["gpt-image-2", defaultModel, defaultModel, "other-example", "embedding"].map(id => ({ id })) });
    }
    assert.equal(JSON.parse(options.body).messages.at(-1).content, "Hi");
    return Response.json({ choices: [{ message: { content: "How are you?" } }] });
  });
  assert.deepEqual(await listModels(defaultBase, "dummy"), [defaultModel, "other-example"]);
  assert.equal(await generate({ API_BASE: defaultBase, API_KEY: "dummy", MODEL: defaultModel }, [], "Hi"), "How are you?");
  assert.deepEqual(calls, ["https://model.invalid/v1/models", "https://model.invalid/v1/chat/completions"]);
  await assert.rejects(listModels(defaultBase, "invalid"), /401/);
});
function makeChat() {
  const data = new Map();
  const storage = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => data.set(key, structuredClone(value)),
    setAlarm: async time => data.set("alarm", time),
    getAlarm: async () => data.get("alarm") ?? null
  };
  const env = { TIME: "21:00", BINDING_ID: "test", OWNER: "me", WX_ORIGIN: "https://ilinkai.weixin.qq.com",
    WX_TOKEN: "wx", API_BASE: "https://api.openai.com/v1", API_KEY: "test", MODEL: "chat-example" };
  return new EnglishChat({ storage }, env);
}

test("Beijing time, late window and same-day suppression", () => {
  assert.equal(due(now, "21:00", ""), true);
  assert.equal(due(now, "21:02", ""), false);
  assert.equal(due(now + 540000, "21:00", ""), false);
  assert.equal(due(now, "21:00", "2026-12-15"), false);
  assert.equal(due(now + 86400000, "21:00", "2026-12-15"), true);
  assert.throws(() => trustedOrigin("https://weixin.qq.com.invalid"));
});

test("first tick, private chat, bounded history and repeated update", async t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-15T02:00:00Z"));
  const chat = makeChat();
  const inbound = { from_user_id: "me", message_type: 1, message_id: 42, context_token: "ctx",
    item_list: [{ type: 1, text_item: { text: "What is a router?" } }] };
  const sent = [];
  const requestModes = [];
  let generated = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requestModes.push(options.redirect);
    const body = JSON.parse(options.body);
    if (url.endsWith("getupdates")) {
      return Response.json({ get_updates_buf: "c", ret: 0, msgs: [
        { ...inbound, from_user_id: "stranger", message_id: 5 },
        { ...inbound, group_id: "group", message_id: 6 }, inbound
      ] });
    }
    if (url.endsWith("chat/completions")) {
      assert.equal(body.model, "chat-example");
      assert.equal(body.store, false);
      generated++;
      return Response.json({ choices: [{ message: { content: "It connects networks." } }] });
    }
    sent.push(body.msg);
    return Response.json({ ret: 0 });
  });
  chat.env.TIME = new Date(Date.now() + 9 * 3600000).toISOString().slice(11,16);
  await chat.fetch();
  assert.ok(await chat.storage.getAlarm());
  await chat.alarm();
  await chat.alarm();
  const state = await chat.storage.get("state");
  assert.equal(state.cursor, "c");
  assert.equal(generated, 1);
  assert.deepEqual(requestModes, ["manual", "manual", "manual", "manual"]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to_user_id, "me");
  assert.equal(sent[0].context_token, "ctx");
  assert.equal(state.history.length, 2);
  await chat.reply(state, "/clear");
  assert.equal(state.history.length, 2);
  assert.equal(state.deletion, undefined);
  // An upgraded deployment may still have today's counters in storage.
  Object.assign(state, { day: "2026-12-15", calls: 50, draw: 3, say: 10 });
  assert.equal((await chat.reply(state, "hi")).text, "It connects networks.");
  assert.equal(generated, 2);
});

const morning = Date.parse("2026-12-16T00:00:00Z"); // 08:00 in Beijing
const evening = Date.parse("2026-12-16T13:00:00Z");

test("morning and evening topics survive restarts and each run once per Beijing day", async () => {
  const chat = makeChat();
  const sent = [];
  const state = { active: true, history: [], binding: "test", time: "21:00", lastDaily: "2026-12-15" };
  chat.send = async (_, text, id) => sent.push({ text, id });
  await chat.remind(state, morning - 1);
  assert.equal(sent.length, 0);
  await chat.remind(state, morning);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /\?/);
  assert.equal(state.lastDaily, "2026-12-15");
  assert.equal(state.lastMorning, "2026-12-16");
  const restarted = new EnglishChat({ storage: chat.storage }, chat.env);
  restarted.send = chat.send;
  for (const at of [morning + 60000, evening - 1, evening, evening + 60000, morning + 86400000]) {
    await restarted.remind(await chat.storage.get("state"), at);
  }
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map(s => s.id)).size, 3);
  assert.equal(new Set(sent.map(s => s.text)).size, 3);
  assert.doesNotMatch(JSON.stringify(sent), /\p{Script=Han}/u);
  const saved = await chat.storage.get("state");
  assert.equal(saved.history.length, 3);
  assert.equal(saved.lastDaily, "2026-12-16");
  assert.equal(saved.lastMorning, "2026-12-17");
  assert.equal(saved.calls, undefined);
});

test("individual slots can be disabled and re-enabled without repeating today's attempt",async()=>{
  const chat=makeChat(),sent=[];
  const state={active:true,history:[],morningOff:true};
  chat.send=async(_,text,key)=>sent.push(key);
  await chat.remind(state,morning);
  assert.equal(sent.length,0);
  await chat.remind(state,evening);
  state.eveningOff=true;
  state.morningOff=false;
  await chat.remind(state,evening+86400000);
  assert.equal(sent.length,1);
  await chat.remind(state,morning+2*86400000);
  await chat.reply(state,"/pause");
  await chat.reply(state,"/resume");
  await chat.remind(state,morning+2*86400000+60000);
  await chat.remind(state,evening+2*86400000);
  assert.deepEqual(sent.map(key=>key.split("-")[0]),["daily","morning","daily"]);
});

test("a failed morning attempt does not retry or consume the evening memory follow-up", async () => {
  const chat = makeChat();
  const state = { active: true, history: [], notes: [{ kind: "project", date: "2026-12-15", quote: "private" }] };
  const attempts = [];
  chat.send = async (_, text) => {
    attempts.push(text);
    if (attempts.length === 1) throw new Error("offline");
  };
  await chat.remind(state, morning);
  await chat.remind(await chat.storage.get("state"), morning + 30000);
  assert.equal(attempts.length, 1);
  assert.equal(state.notes[0].asked, undefined);
  await chat.remind(state, evening);
  assert.equal(attempts.length, 2);
  assert.match(attempts[1], /project/);
  assert.doesNotMatch(attempts[1], /private/);
});

test("changing one check-in keeps the other, and pausing affects both", async () => {
  const chat = makeChat();
  const state = { active: true, history: [] };
  const sent = [];
  chat.send = async (_, text) => sent.push(text);
  assert.match((await chat.reply(state, "/status")).text, /08:00 and 21:00 Beijing time/);
  await chat.reply(state, "/pause");
  await chat.remind(state, morning);
  await chat.remind(state, evening);
  assert.equal(sent.length, 0);
  assert.match((await chat.reply(state, "/status")).text, /paused/);
  await chat.reply(state, "/resume");
  assert.match((await chat.reply(state, "Let's chat every morning at eight thirty.")).text, /08:30 and 21:00/);
  assert.match((await chat.reply(state, "/time 21:30")).text, /08:30 and 21:30/);
  await chat.remind(state, morning + 1800000);
  await chat.reply(state, "/time 09:00");
  await chat.remind(state, morning + 3600000);
  await chat.remind(state, evening + 1800000);
  assert.equal(sent.length, 2);
});

test("existing morning settings keep their attempt record and gain an evening check-in", async () => {
  const chat = makeChat();
  const state = { active: true, time: "08:00", lastDaily: "2026-12-16", history: [] };
  const sent = [];
  chat.send = async (_, text) => sent.push(text);
  await chat.remind(state, morning + 60000);
  assert.equal(sent.length, 0);
  await chat.remind(state, evening);
  assert.equal(sent.length, 1);
  assert.equal(state.lastMorning, state.lastDaily);
});

test("daily prompt, pause, reschedule and fallback", async t => {
  const chat = makeChat();
  const state = { active: false, history: [] };
  let sends = 0;
  chat.send = async () => { sends++; };
  await chat.remind(state, now);
  assert.equal(sends, 0);
  state.active = true;
  await chat.reply(state, "/pause");
  await chat.remind(state, now);
  assert.equal(sends, 0);
  await chat.reply(state, "/resume");
  await chat.remind(state, now);
  await chat.remind(state, now);
  assert.equal(sends, 1);
  assert.equal(state.history.length, 1);
  await chat.reply(state, "/time 22:00");
  await chat.remind(state, now + 86400000);
  assert.equal(sends, 1);
  chat.env.PUSHPLUS_TOKEN = "test";
  chat.send = async () => { throw new Error("test rejection"); };
  let backups = 0;
  let backup;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://www.pushplus.plus/send");
    backup = JSON.parse(options.body);
    assert.equal(JSON.parse(options.body).channel, "wechat");
    backups++;
    return Response.json({ code: 200 });
  });
  await chat.remind(state, now + 90000000);
  assert.equal(backups, 1);
  assert.match(backup.title, /hello from Alex/);
  assert.match(backup.content, /WeChat ClawBot/);
  assert.doesNotMatch(backup.title + backup.content, /\p{Script=Han}/u);
});

const date = "2026-12-15";
function suggested(quote, kind = "interest", replace) {
  return "Oh, that sounds fun!\n[[MEMORY]] " + JSON.stringify({ kind, quote, replace });
}

// Exercise the same receive, pending, send and storage path as a real private chat.
function conversation(t, chat) {
  const requests = [];
  const sent = [];
  let inbound, output, failSend;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith("getupdates")) return Response.json({ msgs: [inbound] });
    if (url.endsWith("chat/completions")) {
      requests.push(body.messages);
      return Response.json({ choices: [{ message: { content: output } }] });
    }
    assert.ok(url.endsWith("sendmessage"));
    if (failSend) throw new Error("offline");
    sent.push(body.msg.item_list[0].text_item.text);
    return Response.json({ ret: 0 });
  });
  return {
    requests, sent,
    async turn(id, text, raw = "Hey!", offline = false) {
      inbound = { from_user_id: "me", message_type: 1, message_id: id, context_token: "ctx",
        item_list: [{ type: 1, text_item: { text } }] };
      output = raw;
      failSend = offline;
      const state = await chat.storage.get("state") ?? { binding: "test", seen: [], history: [] };
      const instance = new EnglishChat({ storage: chat.storage }, chat.env);
      await instance.receive(state);
      return chat.storage.get("state");
    }
  };
}

test("friend remembers across restarts and beyond ten messages, then updates while chat commands stay read-only", async t => {
  const { turn, requests, sent } = conversation(t, makeChat());
  const original = "I like jazz";
  let state = await turn(1, original, suggested(original));
  assert.equal(sent[0], "Oh, that sounds fun!");
  assert.equal(state.notes[0].quote, original);
  assert.doesNotMatch(JSON.stringify(state.history), /MEMORY/);
  for (let id = 2; id <= 7; id++) state = await turn(id, "Hey " + id);
  assert.equal(state.history.length, 14);
  assert.match(JSON.stringify(state.history), /jazz/);
  const changed = "I prefer folk now";
  state = await turn(8, changed, suggested(changed, "interest", 1));
  assert.equal(requests.length, 8);
  assert.match(requests.at(-1)[0].content, /friend/);
  assert.doesNotMatch(requests.at(-1)[0].content, /I like jazz/);
  assert.match(requests.at(-1)[1].content, /I like jazz/);
  assert.equal(requests.at(-1)[1].role, "user");
  assert.equal(requests.at(-1).at(-1).content, changed);
  assert.deepEqual(state.notes.map(n => [n.id, n.quote]), [[1, changed]]);
  await turn(9, "/clear");
  assert.match(sent.at(-1), /private page/);
  await turn(10, "/memory");
  assert.match(sent.at(-1), /1\. I prefer folk now/);
  await turn(11, "/forget 1");
  assert.match(sent.at(-1), /private page/);
  state = await turn(12, "Hi");
  assert.equal(requests.length, 9);
  assert.match(JSON.stringify(requests.at(-1)), /folk/);
  assert.equal(state.notes.length,1);
});

test("pending notes survive retries, commit once on delivery and never leak into WeChat", async t => {
  const chat = makeChat();
  const { turn, sent, requests } = conversation(t, chat);
  const text = "我在做一个音乐网站";
  await assert.rejects(turn(1, text, suggested(text, "project"), true), /offline/);
  assert.equal((await chat.storage.get("state")).notes, undefined);
  await turn(1, text);
  const state = await turn(1, text);
  assert.equal(requests.length, 1);
  assert.deepEqual(sent, ["Oh, that sounds fun!"]);
  assert.equal(state.notes.length, 1);
  assert.equal(state.notes[0].quote, text);
});

test("a queued Chinese reply from before the update is never replayed or saved", async t => {
  const chat = makeChat();
  const { turn, sent, requests } = conversation(t, chat);
  await chat.storage.put("state", { history: [], seen: [], pending: {
    id: "1", attempts: 1, reply: { text: "我没收到你引用的原文。", remember: true }
  } });
  const state = await turn(1, "Hey");
  assert.match(sent[0], /into English/);
  assert.deepEqual(state.history, []);
  assert.equal(requests.length, 0);
});

test("manual notes, pause, resume, deletion and rebinding respect privacy", async t => {
  const chat = makeChat();
  const { turn, requests, sent } = conversation(t, chat);
  const saved={binding:"test",history:[],seen:[],memoryOff:true};
  saved.notes=[{id:1,kind:"manual",quote:"叫我小鱼",date}];
  await chat.storage.put("state",saved);
  await turn(1,"/memory on");
  let state=await turn(2,"Hey");
  assert.equal(state.memoryOff,true);
  assert.doesNotMatch(JSON.stringify(requests[0]),/小鱼/);
  state.memoryOff=false;
  await chat.storage.put("state",state);
  await turn(3,"/memory off");
  await turn(4,"Hi");
  assert.match(requests[1][1].content,/叫我小鱼/);
  state=await turn(5,"/forget all");
  assert.equal(state.notes.length,1);
  assert.match(sent.at(-1),/private page/);
  chat.env.BINDING_ID = "new-binding";
  chat.receive = async () => {};
  await chat.alarm();
  state = await chat.storage.get("state");
  assert.equal(state.binding, "new-binding");
  assert.doesNotMatch(JSON.stringify(state), /小鱼/);
  assert.equal(requests.length, 2);
});

test("unverifiable, sensitive, private or malformed suggestions are ignored", () => {
  for (const [input, raw] of [
    ["Hi", suggested("I play chess")],
    ["I play chess", suggested("I play chess", "manual")],
    ["Hi", "Oh, that sounds fun!\n[[MEMORY]] {\"kind\":"]
  ]) {
    assert.deepEqual(parseChat(raw, {}, input, date), { text: "Oh, that sounds fun!", remember: true });
  }
  for (const input of ["I play chess, don't remember this", "别记这个，我喜欢下棋", "我的密码是 hello", "My number is 123456789"]) {
    assert.deepEqual(parseChat(suggested(input), {}, input, date), { text: "Oh, that sounds fun!", remember: false });
  }
  const state = {};
  memoryCommand(state, "/remember API key xyz", date);
  assert.equal(state.notes, undefined);
});

test("one delivered conversation can teach three grounded details, once across retries", async t => {
  const chat = makeChat();
  const { turn, requests, sent } = conversation(t, chat);
  const input = "我喜欢爵士乐。我每周去游泳。我第一次独自去了海边。";
  const output = "That first solo trip sounds memorable!\n[[MEMORY]] " + JSON.stringify([
    { kind: "interest", quote: "我喜欢爵士乐" },
    { kind: "interest", quote: "I collect guitars" },
    { kind: "routine", quote: "我每周去游泳" },
    { kind: "experience", quote: "我第一次独自去了海边" },
    { kind: "goal", quote: "去游泳" }
  ]);
  await assert.rejects(turn(1, input, output, true), /offline/);
  assert.equal((await chat.storage.get("state")).notes, undefined);
  const state = await turn(1, input);
  assert.deepEqual(state.notes.map(n => n.kind), ["interest", "routine", "experience"]);
  assert.equal(requests.length, 1);
  assert.deepEqual(sent, ["That first solo trip sounds memorable!"]);
  assert.doesNotMatch(JSON.stringify(state.history), /MEMORY|guitars/);
});

test("explicit statements without metadata, repetition, coexistence, corrections and manual protection", async t => {
  const chat=makeChat();
  const { turn } = conversation(t, chat);
  let state = await turn(1, "我喜欢游泳。我每周去跑步。My goal is to learn Italian.");
  assert.deepEqual(state.notes.map(n => n.kind), ["interest", "routine", "goal"]);
  state = await turn(2, "我喜欢游泳！");
  assert.equal(state.notes[0].mentions, 2);
  state = await turn(3, "我也喜欢骑行", suggested("我也喜欢骑行", "interest", 1));
  assert.equal(state.notes.length, 4);
  state = await turn(4, "我不再喜欢游泳了。");
  assert.equal(state.notes[0].quote, "我不再喜欢游泳了");
  assert.equal(state.notes[3].quote, "我也喜欢骑行");
  saveNote(state,{kind:"manual",quote:"I like pottery",date});
  await chat.storage.put("state",state);
  state = await turn(6, "I don't like pottery anymore", suggested("I don't like pottery anymore", "interest", 5));
  assert.equal(state.notes[4].kind, "manual");
  assert.equal(state.notes[4].quote, "I like pottery");
});

test("examples, opt-outs, third-party claims and quoted private text don't become automatic notes", () => {
  for (const input of ["Translate: I love tea.", "I love tea, just kidding.", "Imagine I love tea.",
    'My sister said "I love tea"', "I love tea, don't record this", "I love tea, my password is 123",
    "翻译一下我喜欢滑雪", "假如我喜欢滑雪", "并不是我喜欢滑雪", "我喜欢滑雪，别记录"]) {
    const quote = input.includes("tea") ? "I love tea" : "我喜欢滑雪";
    assert.equal(parseChat(suggested(quote), {}, input, date).notes, undefined, input);
    assert.equal(parseChat("OK", {}, input, date).notes, undefined, input);
  }
  assert.equal(parseChat("OK", {}, "I like coffee", date, { title: "keep this private" }).remember, false);
  assert.equal(parseChat("OK", { memoryOff: true }, "I like coffee", date).notes, undefined);
});

test("retrieval keeps old topical notes within a bounded prompt and all pages are addressable", () => {
  const state = {};
  saveNote(state, { kind: "experience", quote: "我第一次参加爵士音乐节", date });
  for (let i = 0; i < 70; i++) saveNote(state, { kind: "interest", quote: "hobby " + i, date });
  assert.equal(state.notes.length, 71);
  const content = memoryContext(state, "How about a concert?")[0].content;
  assert.match(content, /爵士音乐节/);
  assert.match(content, /hobby 69/);
  assert.equal(JSON.parse(content.split("\n")[1]).length, 12);
  assert.match(memoryCommand(state, "/memory", date), /Next: \/memory 2/);
  assert.match(memoryCommand(state, "/memory 11", date), /1\. \[experience/);
  assert.match(memoryCommand(state, "/memory 12", date), /1 to 11/);
  assert.deepEqual(memoryContext({ ...state, memoryOff: true }, "concert"), []);
});

test("private turns never return as recent context, and memory controls run locally", async t => {
  const chat = makeChat();
  const { turn, requests } = conversation(t, chat);
  await turn(1, "别记这个，我喜欢下棋", "Chess is great!\n[[MEMORY]] {\"kind\":\"interest\",\"quote\":\"我喜欢下棋\"}");
  const state = await turn(2, "Hey");
  assert.doesNotMatch(JSON.stringify(requests[1]), /下棋|Chess/);
  assert.equal(state.notes, undefined);
  await turn(3, "/remember Call me Max");
  const result = await turn(4, "/memory");
  assert.equal(result.notes,undefined);
  assert.equal(requests.length, 2);
});

test("capacity protects manual entries, recent plans expire and check-ins omit private details", async () => {
  const chat = makeChat();
  const state = { active: true, history: [] };
  saveNote(state,{kind:"manual",quote:"I like tea",date});
  for (let id = 1; id <= 300; id++) saveNote(state, { kind: "interest", quote: "hobby " + id, date });
  assert.equal(state.notes.length, 301);
  assert.equal(state.notes[0].quote, "I like tea");
  assert.equal(state.notes[1].quote, "hobby 1");
  saveNote(state, { kind: "plan", quote: "I am going to Mars", date });
  const sent = [];
  chat.send = async (_, text) => sent.push(text);
  await chat.remind(state, now + 86400000);
  await chat.remind(state, now + 2 * 86400000);
  assert.match(sent[0], /plans you mentioned/);
  assert.doesNotMatch(sent[0], /Mars/);
  assert.doesNotMatch(sent[1], /plans you mentioned/);
  assert.equal(expirePlans(state, "2026-12-28"), false);
  assert.equal(expirePlans(state, "2026-12-29"), true);
  assert.doesNotMatch(JSON.stringify(state.notes), /Mars/);
});

test("calendar plans survive the old two-week cutoff, expire after the event, and respect rescheduling",()=>{
  const state={};
  const date="2026-12-19";
  const update=(quote,id)=>{
    const notes=parseChat(suggested(quote,"plan",id),state,quote,date).notes;
    assert.equal(notes?.length,1,quote);
    saveNote(state,notes[0],[]);
  };
  update("我下个月有场 Atlas 面试");
  assert.deepEqual([state.notes[0].start,state.notes[0].end],["2027-01-01","2027-01-31"]);
  update("My Echo interview was moved to next Tuesday",1);
  assert.equal(state.notes.length,2);
  update("Atlas 面试改到下个月20号",1);
  assert.equal(state.notes[0].start,"2027-01-20");
  assert.equal(state.notes[0].past[0].quote,"我下个月有场 Atlas 面试");
  assert.equal(state.notes[1].end,"2026-12-22");
  expirePlans(state,"2027-01-23");
  assert.equal(state.notes.length,1);
  expirePlans(state,"2027-01-24");
  assert.equal(state.notes.length,0);
  update("My interview is on 2027-02-18");
  assert.equal(state.notes[0].start,"2027-02-18");
  assert.equal(planWindow("meeting on February 29, 2027",date),undefined);
  assert.equal(planWindow("明天改到后天",date).end,"2026-12-21");
  assert.equal(planWindow("next weekend",date).start,"2026-12-26");
  assert.equal(planWindow("I have an exam next month on the 3rd",date).end,"2027-01-03");
  assert.equal(parseChat("OK",{},"2027-02-18 my phone number is 123456789",date).remember,false);
});

test("temporary interests and ordinary feelings never rewrite a lasting preference or outlive their context",()=>{
  const state={};
  const date="2026-12-19";
  const learn=(input,raw="Hey!")=>{
    for(const n of parseChat(raw,state,input,date).notes||[]) saveNote(state,n,[]);
  };
  learn("我喜欢打游戏");
  const change="我最近不太想打游戏";
  learn(change,suggested(change,"interest",1));
  learn("今天心情很差");
  learn("我朋友今天心情很差");
  learn("我抑郁了，今天心情很差");
  learn("I feel sad. Don't save this.");
  assert.deepEqual(state.notes.map(n=>n.kind),["interest","temporary","mood"]);
  assert.match(JSON.stringify(memoryContext(state,"game",false,"2026-12-21")),/心情很差/);
  expirePlans(state,"2026-12-22");
  assert.deepEqual(state.notes.map(n=>n.kind),["interest","temporary"]);
  expirePlans(state,"2027-01-02");
  assert.deepEqual(state.notes.map(n=>n.kind),["interest"]);
  const history=["今天心情很差","That's rough."].map((content,i)=>({role:i?"assistant":"user",content,at:Date.parse(date)}));
  assert.equal(chatContext(history,"hi",{},"2026-12-22").length,0);
  assert.match(JSON.stringify(chatContext(history,"what did I say?",{conversation:true},"2026-12-22")),/心情很差/);
});

test("calendar month recall spans new years and leap days",()=>{
  assert.deepEqual(requestedDates("两个月前","2027-01-12"),{start:"2026-11-01",end:"2026-11-30"});
  assert.deepEqual(requestedDates("two months ago","2024-04-02"),{start:"2024-02-01",end:"2024-02-29"});
  assert.deepEqual(requestedDates("in November","2027-01-01"),{start:"2026-11-01",end:"2026-11-30"});
  assert.deepEqual(requestedDates("2025年9月","2026-12-12"),{start:"2025-09-01",end:"2025-09-30"});
});

test("WeChat keeps every ID in a burst and retries only the failed bubble after restart", async t => {
  const chat = makeChat();
  let calls = 0, failed = false;
  const clients = [];
  const batch = ["I like badminton.", "Tonight!", "/status"].map((text,i) => ({
    from_user_id: "me", message_type: 1, message_id: i+1, context_token: "ctx"+i,
    item_list: [{ type: 1, text_item: { text } }]
  }));
  t.mock.method(globalThis,"fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith("getupdates")) return Response.json({ msgs: batch });
    if (url.endsWith("/chat/completions")) {
      calls++;
      assert.equal(body.messages.at(-1).content, "I like badminton.\nTonight!");
      return Response.json({ choices: [{ message: { content: "Nice!\n\nGood luck!" } }] });
    }
    clients.push(body.msg.client_id);
    if (clients.length === 2 && !failed) { failed = true; throw new Error("offline"); }
    return Response.json({ ret: 0, message_id: 50 + clients.length });
  });
  const receive = async () => new EnglishChat({ storage: chat.storage }, chat.env)
    .receive(await chat.storage.get("state") || { history: [], seen: [] });
  await assert.rejects(receive(), /offline/);
  await receive();
  await receive();
  assert.deepEqual(clients, ["reply-1","reply-1-2","reply-1-2","reply-3"]);
  assert.equal(calls,1);
  const state = await chat.storage.get("state");
  assert.deepEqual(state.history.map(m => m.id), ["1","2","51","53"]);
  assert.equal(state.notes.length,1);
});

test("natural chat distinguishes venting, advice, goodbyes and pronunciation practice",()=>{
  assert.equal(chatMoment("I'm exhausted. Just listen, no advice."),"listen");
  assert.equal(chatMoment("今天很累，我该怎么办？"),"advice");
  assert.equal(chatMoment("Okay, good night Alex!"),"closing");
  assert.equal(chatMoment("I had a good night out."),"chat");
  assert.equal(chatMoment("我只想吐槽一下"),"listen");
  assert.ok(collectDelay("But")>collectDelay("I won") && collectDelay("I won")>collectDelay("Really?"));
  assert.ok(bubbleDelay("Hi","Go!")<bubbleDelay("Congratulations!","That was worth the wait."));
  const shape=(text,answer,input={})=>{
    const reply={text:answer};
    shapeReply(reply,text,input);
    return reply.parts;
  };
  assert.deepEqual(shape("晚安","Sleep tight!\n\nWhat about tomorrow?"),["Sleep tight!"]);
  assert.deepEqual(shape("Bye","Anything else?"),["Talk soon!"]);
  assert.deepEqual(shape("Just listen","That sounds hard. Want to talk about it?"),["That sounds hard."]);
  assert.deepEqual(shape("Just listen","I'm here. Are you safe?"),["I'm here. Are you safe?"]);
  assert.equal(shape("Good night","Nice!\n\nTry linking those words.",{practice:true}).length,2);
  assert.match(replyGuidance([{role:"assistant",content:"How did it go?"}],"I got in!",{}),/already asked/);
});

function wxText(id,text){
  return {from_user_id:"me",message_type:1,message_id:id,context_token:"ctx"+id,item_list:[{type:1,text_item:{text}}]};
}

test("WeChat merges across polls, ignores redelivery and keeps the cursor on failed sends",async t=>{
  const chat=makeChat(), calls=[], sent=[];
  chat.env.ALEX_CHAT_MODE="natural";
  const a=wxText(1,"My trip is on Monday"), b=wxText(2,"Actually Tuesday!");
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url.endsWith("getupdates")){
      const c=body.get_updates_buf;
      if(!c)return Response.json({msgs:[a],get_updates_buf:"one"});
      if(c==="one")return Response.json({msgs:[a,b,{...wxText(3,"Other"),from_user_id:"other"}],get_updates_buf:"two"});
      return Response.json({msgs:[],get_updates_buf:"two"});
    }
    if(url.endsWith("/chat/completions")){
      calls.push(body.messages);
      return Response.json({choices:[{message:{content:"[[SPEAK]]\nTuesday it is!"}}]});
    }
    sent.push(body.msg);
    if(sent.length===1)throw Error("offline");
    return Response.json({message_id:10});
  });
  const receive=async()=>new EnglishChat({storage:chat.storage},chat.env).receive(await chat.storage.get("state")||{history:[],seen:[],cursor:""});
  await assert.rejects(receive(),/offline/);
  assert.equal((await chat.storage.get("state")).cursor,"");
  await receive();
  assert.equal(calls.length,1);
  assert.match(calls[0][0].content,/last correction/);
  assert.equal(calls[0].at(-1).content,"My trip is on Monday\nActually Tuesday!");
  assert.deepEqual(sent.map(m=>m.client_id),["reply-1","reply-1"]);
  assert.equal(sent[0].context_token,"ctx2");
  const state=await chat.storage.get("state");
  assert.equal(state.cursor,"two");
  assert.equal(state.speechMode,"manual");
  assert.deepEqual(state.seen,["1","2"]);
  assert.deepEqual(state.history.map(m=>m.id),["1","2","10"]);
});

test("WeChat notices an interruption while sending, drops unsent bubbles and aborts the spare poll",async t=>{
  const chat=makeChat(),sent=[];
  chat.env.ALEX_CHAT_MODE="natural";
  let more,signal;
  const incoming=new Promise(resolve=>{more=resolve});
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url.endsWith("getupdates")){
      if(!body.get_updates_buf)return Response.json({msgs:[wxText(1,"Guess what?")],get_updates_buf:"one"});
      if(body.get_updates_buf==="one")return incoming;
      signal=init.signal;
      return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error("end"))));
    }
    if(url.endsWith("/chat/completions")){
      return Response.json({choices:[{message:{content:sent.length?"That explains it.":"What!\n\nOld follow-up."}}]});
    }
    sent.push(body.msg.item_list[0].text_item.text);
    more(Response.json({msgs:[wxText(2,"I got the job!")],get_updates_buf:"two"}));
    return Response.json({message_id:sent.length+10});
  });
  await chat.receive({history:[],seen:[],cursor:""});
  const state=await chat.storage.get("state");
  assert.equal(signal.aborted,true);
  assert.deepEqual(sent,["What!","That explains it."]);
  assert.equal(state.cursor,"two");
  assert.doesNotMatch(JSON.stringify(state.history),/Old follow-up/);
  assert.deepEqual(state.seen,["1","2"]);
});

test("a new WeChat message after restart cancels the pending tail but retains delivered history",async t=>{
  const chat=makeChat(),sent=[];
  chat.env.ALEX_CHAT_MODE="natural";
  const state={history:[],seen:[],context:"old",pending:{id:"1",ids:["1"],attempts:1,delivered:["10"],
    incoming:[{role:"user",id:"1",content:"Hi"}],reply:{remember:true,text:"Hey!\n\nOld tail.",parts:["Hey!","Old tail."]}}};
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    if(url.endsWith("getupdates"))return Response.json({msgs:[wxText(2,"Wait a second.")]});
    if(url.endsWith("/chat/completions"))return Response.json({choices:[{message:{content:"Sure!"}}]});
    sent.push(JSON.parse(init.body).msg.item_list[0].text_item.text);
    return Response.json({message_id:11});
  });
  await chat.receive(state);
  assert.deepEqual(sent,["Sure!"]);
  assert.deepEqual(state.history.map(m=>m.content),["Hi","Hey!","Wait a second.","Sure!"]);
});

test("short texts and lists stay together, long texts split at meaningful boundaries", async () => {
  const { bubbles } = await import("./dialogue.js");
  for (const text of ["Absolutely!", "1. Hi\n\n2. Hello", "Try " + "https://example.org/path/".repeat(10)]) {
    assert.deepEqual(bubbles(text), [text]);
  }
  const long = "I told Dr. Green the result was 4.5 today and she was delighted. It was the best score she had seen since the school opened.";
  assert.equal(bubbles(long).length,2);
  assert.equal(bubbles(long).join(" "),long);
  assert.equal(bubbles("Yay!\n\nA\n\nB\n\nC").length,3);
});

test("Beijing date ranges distinguish calendar periods from rolling windows in Chinese and English", () => {
  for (const [today, terms, start, end = start] of [
    ["2026-12-17", ["上周", "last week", "上个星期"], "2026-12-07", "2026-12-13"],
    ["2026-12-17", ["上周五", "上个星期五", "last Friday"], "2026-12-11"],
    ["2026-12-17", ["三天前", "3 天前", "three days ago"], "2026-12-14"],
    ["2026-12-17", ["上个月", "last month"], "2026-11-01", "2026-11-30"],
    ["2026-12-17", ["最近一个月", "过去30天", "the past month", "the last 30 days"], "2026-11-18", "2026-12-17"],
    ["2026-12-17", ["过去两周", "past two weeks"], "2026-12-04", "2026-12-17"],
    ["2026-12-17", ["上周末", "last weekend"], "2026-12-12", "2026-12-13"],
    ["2026-12-17", ["2026-12-01 to 2026-12-05", "2026年12月1日至2026年12月5日"], "2026-12-01", "2026-12-05"],
    ["2027-01-01", ["上月", "last month"], "2026-12-01", "2026-12-31"],
    ["2027-01-01", ["本周", "this week"], "2026-12-28", "2027-01-01"],
    ["2027-01-04", ["上周", "last week"], "2026-12-28", "2027-01-03"],
    ["2024-03-01", ["昨天", "yesterday", "2024/2/29", "2024年2月29日"], "2024-02-29"],
    ["2024-03-01", ["上个月", "last month"], "2024-02-01", "2024-02-29"],
    ["2024-03-01", ["前天", "the day before yesterday"], "2024-02-28"],
    ["2024-03-01", ["今天", "today"], "2024-03-01"]
  ]) {
    for (const term of terms) assert.deepEqual(requestedDates(term, today), { start, end }, term);
  }
  assert.equal(requestedDates("2025-02-29", "2026-12-17").invalid, true);
  assert.equal(requestedDates("our last conversation", "2026-12-17"), undefined);
  for (const q of ["我们上周在微信讨论过旅行吗？", "帮我找三天前的消息", "Show me messages from last month", "What did we discuss last Friday?"]) {
    assert.equal(naturalAction(q)?.conversation, true, q);
  }
  assert.equal(naturalAction("我上周参加了比赛"), undefined);
});

test("legacy note deletion matches complete phrases, protects sibling bubbles and keeps platforms separate", () => {
  const user = (content, at, platform = "QQ") => ({ role: "user", content, at, platform });
  const reply = (content, at, platform = "QQ") => ({ role: "assistant", content, at, platform });
  const history = [
    user("I like tea."), reply("Nice!"), user("A teapot"), reply("Hello!"),
    user("Let's have TEA!", 5), user("My bicycle arrived", 5), reply("I remember!", 5),
    user("What a party", 5, "WeChat"), reply("Indeed!", 5, "WeChat"),
    user("我爱爬山。", 7), reply("What a nice hobby!", 7)
  ];
  const removed = quote => [...relatedMessages(history, { quote })].map(m => m.content);
  assert.deepEqual(removed("tea"), ["I like tea.", "Nice!", "Let's have TEA!", "I remember!"]);
  assert.deepEqual(removed("art"), []);
  assert.deepEqual(removed("我爱爬山"), ["我爱爬山。", "What a nice hobby!"]);
});

test("daily check-ins wait before retrying explicit refusals, then stop",async()=>{
  const chat=makeChat();
  let calls=0;
  chat.send=async()=>{calls++;throw Object.assign(new Error(),{rejected:true})};
  await chat.remind({active:true,history:[]},morning);
  for(const n of [0,1,2,3,4,5,8])await chat.remind(await chat.storage.get("state"),morning+n*60000);
  assert.equal(calls,3);
});
