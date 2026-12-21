import test from "node:test";
import assert from "node:assert/strict";
import { EnglishChat } from "./worker.js";
import { qqTurn, downloadQQImage } from "./qq-api.js";
import { stickers } from "./assets/stickers.js";

const owner = "my-owner";
const cfg = { appId: "12345678", appSecret: "test-secret", owner };
const msg = (id, content, fields = {}) => ({ id: String(id), author: { user_openid: owner }, content, ...fields });
const quote = (content, idx = "ref==") => ({
  message_type: 103, message_scene: { ext: ["ref_msg_idx=" + idx, "msg_idx=current==", "auth_token=private"] },
  msg_elements: [{ msg_idx: idx, message_type: 103, content }]
});

function setup(t, config = cfg) {
  const wx = { history: [{ role: "user", content: "wx-only" }], notes: [{ quote: "wx-private" }], binding: "wx" };
  const data = new Map([["state", structuredClone(wx)]]);
  const ctx = { storage: {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => data.set(key, structuredClone(value)),
    getAlarm: async () => 1
  }, waitUntil() {} };
  const env = { API_BASE: "https://model.invalid", API_KEY: "model-key", MODEL: "chat", VISION_MODEL: "vision",
    IMAGE_MODEL: "drawing", QQ_CONFIG: JSON.stringify(config), OWNER: "wx-only", WX_TOKEN: "wx-secret", PUSHPLUS_TOKEN: "wx-notify" };
  const log = { calls: [], sent: [], files: [], tokens: 0, downloads: 0, fail: 0, response: "Hey!" };
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(init.redirect, "manual");
    const body = init.body && JSON.parse(init.body);
    if (url.host === "model.invalid") {
      assert.equal(init.headers.Authorization, "Bearer model-key");
      log.calls.push(body);
      if (url.pathname.endsWith("generations")) return Response.json({ data: [{ b64_json: stickers.yay }] });
      if (url.pathname.endsWith("speech")) return new Response("ID3mock");
      return Response.json({ choices: [{ message: { content: log.response } }] });
    }
    if (url.host === "cdn.qpic.cn") {
      assert.equal(init.headers, undefined);
      log.downloads++;
      return new Response(Buffer.from(stickers.hug, "base64"));
    }
    assert.equal(url.origin, "https://api.bot.qq.com");
    if (url.pathname === "/app/getAppAccessToken") {
      assert.deepEqual(body, { appId: cfg.appId, clientSecret: cfg.appSecret });
      log.tokens++;
      return Response.json({ access_token: "mock-qq", expires_in: 7200 });
    }
    assert.equal(init.headers.Authorization, "QQBot mock-qq");
    if (url.pathname === "/gateway") return Response.json({ url: "wss://api.bot.qq.com/websocket/" });
    if (url.pathname.endsWith("/files")) {
      assert.equal(body.srv_send_msg, false);
      log.files.push(body);
      if(log.rejectUpload && body.file_type===3)return Response.json({code:400});
      if(body.file_type===3)return Response.json({file_info:"speech-reference"});
      return Response.json({ file_info: "media-reference" });
    }
    assert.equal(url.pathname, "/v2/users/" + owner + "/messages");
    log.sent.push(body);
    if(log.rejectVoice && body.media?.file_info==="speech-reference")return Response.json({code:400});
    if (log.fail-- > 0) return new Response(null, { status: 503 });
    return Response.json({ id: "sent", ext_info: { ref_idx: "out-" + body.msg_id } });
  });
  const chat = new EnglishChat(ctx, env);
  const qq = chat.qq;
  t.after(() => {
    assert.deepEqual(data.get("state"), wx);
    assert.doesNotMatch(JSON.stringify(log), /wx-only|wx-private|wx-secret|wx-notify|test-secret|auth_token/);
  });
  return { ctx, env, qq, chat, log, data, turn: (...args) => qq.handle(msg(...args)) };
}

test("QQ falls back to the Aura MP3 for invalid speech and recognizes PDF list attachments without treating them as commands",async t=>{
  const {qq,log,turn}=setup(t);
  qq.chat.env.AI={run:async()=>new Response("ID3synthetic").body};
  await turn(1,"/say thorough");
  assert.equal(log.files[0].file_name,"Alex.mp3");
  assert.equal(Buffer.from(log.files[0].file_data,"base64").toString(),"ID3synthetic");
  assert.equal(log.sent[0].media.file_info,"media-reference");
  const input=qqTurn(msg(2,"",{attachments:[{filename:"vocab.pdf",content_type:"application/pdf",url:"https://cdn.qpic.cn/test"}]}),[]).input;
  assert.equal(input.pdf.file_name,"vocab.pdf");
  assert.equal(input.error,undefined);
});

test("optional spoken chat is per-channel, opt-in and limited to a visible English paragraph",async t=>{
  const {qq,log,turn}=setup(t);
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const calls=[];
  qq.chat.env.AI={run:async(_,req)=>{calls.push(req.text);return new Response(Buffer.concat(Array(42).fill(frame))).body}};
  log.response="[[SPEAK]]\nGood to hear from you!";
  await turn(1,"Hey");
  assert.equal(log.sent.at(-1).content,"Good to hear from you!");
  await turn(2,"/voice replies");
  await turn(3,"Hi");
  await turn(4,"/voice auto");
  await turn(5,"Text only please");
  assert.equal(calls.length,0);
  await turn(6,"How are things?");
  assert.match(log.calls.at(-1).messages[0].content,/\[\[SPEAK\]\]/);
  assert.equal(log.sent.at(-1).media.file_info,"speech-reference");
  await turn(7,"Hi again");
  assert.deepEqual(calls,["Good to hear from you!"]);
  await turn(8,"/voice manual");
  assert.equal((await qq.load()).speechMode,"manual");
});

test("QQ natural replies can speak twice in quick succession and retry without another synthesis",async t=>{
  const {qq,log,turn}=setup(t);
  const frame=Buffer.alloc(144),calls=[];
  frame.writeUInt32BE(0xfff364c0);
  qq.chat.env.ALEX_CHAT_MODE="natural";
  qq.chat.env.AI={run:async(_,req)=>{
    calls.push(req.text);
    return new Response(Buffer.concat(Array(42).fill(frame))).body;
  }};
  t.mock.method(Date,"now",()=>1700000000000);
  log.fail=1;
  log.response="[[SPEAK]]\nYou did it!";
  await turn(1,"I passed!");
  await turn(1,"I passed!");
  log.response="[[SPEAK]]\nNow we celebrate!\n\nYou earned it.";
  await turn(2,"Time to party!");
  await turn(3,"Right!");
  assert.deepEqual(calls,["You did it!","Now we celebrate!"]);
  assert.equal(log.files.length,2);
  assert.deepEqual(log.sent.filter(m=>m.media).map(m=>m.msg_id),["1","2"]);
  assert.deepEqual(log.sent.filter(m=>m.msg_id==="2").map(m=>m.content),["Now we celebrate!","You earned it.",undefined]);
  assert.match(log.calls[1].messages[0].content,/quick voice exchange/);
  log.response="[[SPEAK]]\nThis should be quiet.";
  await turn(4,"Text only please");
  await turn(5,"Just listen, I had a rough day.");
  await turn(6,"Good night!");
  await turn(7,"Explain",quote("Hello"));
  await turn(8,"/voice manual");
  await turn(9,"We did it!");
  assert.equal((await qq.load()).speechMode,"manual");
  assert.equal(calls.length,2);
});

test("QQ sends the text first and skips synthesis if the user cuts in",async t=>{
  const {qq,log}=setup(t);
  const spoken=[],sent=[];
  qq.chat.env.ALEX_CHAT_MODE="natural";
  qq.chat.env.AI={run:async(_,body)=>{spoken.push(body.text);return new Response("ID3audio").body}};
  log.response="[[SPEAK]]\nThat's fantastic!";
  qq.api.send=async(owner,id,text)=>{
    sent.push(text);
    if(id==="1"){
      log.response="Of course.";
      qq.incoming(msg(2,"Wait a moment?"));
    }
    return id;
  };
  qq.incoming(msg(1,"Guess what?"));
  await qq.serial;
  await qq.serial;
  assert.deepEqual(sent,["That's fantastic!","Of course."]);
  assert.deepEqual(spoken,[]);
  assert.deepEqual(log.files,[]);
});

test("natural reactions respect context, allow different cards and never start a drawing",async t=>{
  const {qq,log,turn}=setup(t);
  qq.chat.env.ALEX_CHAT_MODE="natural";
  log.response="I'm here.\n[[STICKER:haha]]";
  await turn(1,"I just want to vent.");
  await turn(2,"只发文字");
  assert.equal(log.files.length,0);
  log.response="Yes!\n[[CARD:yay|First win!]]";
  await turn(3,"My first win!");
  log.response="Yes!\n[[CARD:yay|Second win!]]";
  await turn(4,"My second win!");
  assert.equal(log.files.length,2);
  assert.ok(log.calls.every(c=>c.messages));
});

test("QQ speech help preserves the command in plain text without generating audio",async t=>{
  const {log,turn}=setup(t);
  await turn(1,"/bubble");
  await turn(2,"/mp3 你好");
  assert.ok(log.sent[0].content.endsWith("/bubble Good morning!"));
  assert.ok(log.sent[1].content.endsWith("/mp3 Good morning!"));
  assert.doesNotMatch(log.sent[0].content,/WeChat|```|\/say/);
  assert.equal(log.calls.length,0);
  assert.equal(log.files.length,0);
});

test("QQ native voice, explicit files and format fallback never synthesize twice",async t=>{
  const {qq,log,turn}=setup(t);
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const mp3=Buffer.concat(Array(42).fill(frame));
  let calls=0;
  qq.chat.env.AI={run:async()=>{calls++;return new Response(mp3).body}};
  await turn(1,"Pronounce thorough");
  assert.equal(log.files[0].file_type,3);
  assert.equal(log.files[0].file_name,undefined);
  assert.equal(Buffer.from(log.files[0].file_data,"base64").toString("ascii",0,10),"\x02#!SILK_V3");
  assert.deepEqual(log.sent[0].media,{file_info:"speech-reference"});
  await turn(2,"/mp3 Hello");
  assert.equal(log.files[1].file_type,4);
  log.rejectUpload=true;
  await turn(3,"/say Hello");
  log.rejectUpload=false;
  log.rejectVoice=true;
  await turn(4,"/say Hello");
  assert.deepEqual(log.files.map(f=>f.file_type),[3,4,3,4,3,4]);
  assert.equal(log.files.at(-1).file_data,mp3.toString("base64"));
  assert.equal(log.sent.at(-1).media.file_info,"media-reference");
  assert.equal(calls,4);
  log.rejectVoice=false;
  log.fail=1;
  await turn(5,"/say Hello");
  assert.equal(calls,5);
  assert.equal(log.files.length,7);
  assert.deepEqual(log.sent.at(-2),log.sent.at(-1));
  await turn(6,"/voice file");
  await turn(7,"/say Hello");
  assert.equal(log.files.at(-1).file_type,4);
  assert.equal(calls,6);
});

test("QQ owner, platform, duplicate events, memory, deletion and quotes are scoped", async t => {
  const { qq, turn, log, env, ctx } = setup(t);
  await turn(1, "/remember bad", { author: { user_openid: "other" } });
  await turn(1, "/remember bad", { group_openid: "group" });
  await turn(1, "Hi", { author: { user_openid: owner, bot: true } });
  assert.equal(log.tokens, 0);
  await qq.chat.storage.put("state",{...await qq.load(),notes:[{kind:"manual",quote:"cherries",id:1}]});
  await turn(1, "/remember cherries");
  await turn(1, "/remember cherries");
  await turn(2, "Hello");
  await turn(3, "What?", quote("/forget all"));
  await turn(4, "Explain", quote("", "out-2"));
  assert.equal(log.sent.length, 4);
  assert.match(log.calls[0].messages[0].content, /talking on QQ/);
  assert.doesNotMatch(JSON.stringify(log.calls), /WeChat|wechatQuote/);
  assert.equal(JSON.parse(log.calls[1].messages.at(-1).content).qqQuote.text, "/forget all");
  assert.equal(JSON.parse(log.calls[2].messages.at(-1).content).qqQuote.text, "Hey!");
  assert.equal(log.tokens, 1);
  assert.equal((await qq.load()).notes[0].quote, "cherries");
  await turn(5, "/forget all");
  await turn(6, "yes", quote("yes"));
  assert.equal((await qq.load()).notes.length, 1);
  await turn(7, "/forget all");
  await turn(8, "yes");
  assert.equal((await qq.load()).notes.length, 1);
  await turn(9, "/remember private");
  const stranger = new EnglishChat(ctx, { ...env, QQ_CONFIG: JSON.stringify({ ...cfg, owner: "another" }) });
  assert.equal((await stranger.qq.load()).notes, undefined);
  assert.equal(qq.chat.env.PUSHPLUS_TOKEN, undefined);
});

test("one-time private QQ pairing rejects strangers, quoted codes, expired codes and replays", async t => {
  const pairCode = "ab".repeat(12);
  const { qq, turn, log, ctx, env, data } = setup(t, { ...cfg, owner: undefined, pairCode, expires: Date.now() + 60000 });
  const content = "/pair " + pairCode;
  await turn(1, "Hi");
  await turn(2, content, quote("Hi"));
  await turn(3, content, { attachments: [{}] });
  assert.equal(log.sent.length, 0);
  const expired = new EnglishChat(ctx, { ...env, QQ_CONFIG: JSON.stringify({ ...cfg, owner: undefined, pairCode, expires: 1 }) });
  await expired.qq.handle(msg(4, content));
  assert.equal(data.has(qq.key), false);
  await turn(5, content);
  await turn(5, content);
  await turn(6, content, { author: { user_openid: "other" } });
  assert.equal(log.sent.length, 1);
  assert.equal(log.calls.length, 0);
  const restarted = new EnglishChat(ctx, env);
  await restarted.qq.handle(msg(7, "/status"));
  assert.match(log.sent[1].content, /paused/);
  assert.doesNotMatch(JSON.stringify(log), new RegExp(pairCode));
});

test("QQ media retries keep the generation, upload and message sequence stable", async t => {
  const { turn, log, qq } = setup(t);
  log.fail = 1;
  await turn(1, "Draw a forest");
  await turn(1, "Draw a forest");
  assert.equal(log.calls.length, 1);
  assert.equal(log.files.length, 1);
  assert.equal(log.sent.length, 2);
  assert.deepEqual(log.sent[0], log.sent[1]);
  assert.deepEqual(log.sent[0], { msg_id: "1", msg_seq: 1, msg_type: 7, media: { file_info: "media-reference" } });
  await turn(2, "/say Good morning!");
  await turn(3, "/avatar");
  await turn(4, "/card yay Congrats!");
  assert.deepEqual(log.files.map(f => f.file_type), [1, 4, 1, 1]);
  assert.equal(log.files[1].file_name, "Alex.mp3");
  log.response = "High five!\n[[STICKER:yay]]";
  await turn(5, "I won!");
  assert.deepEqual(log.sent.slice(-2).map(m => [m.msg_id, m.msg_seq]), [["5", 1], ["5", 2]]);
  assert.doesNotMatch(JSON.stringify(await qq.load()), /media-reference|forest|Alex\.mp3|file_data/);
});

test("QQ photos, quoted photos, ASR and mixed input cannot issue commands", async t => {
  const { log, turn, qq } = setup(t);
  const photo = { content_type: "image/png", url: "https://cdn.qpic.cn/photo?private=1" };
  await turn(1, "/draw a cat", { attachments: [photo] });
  await turn(2, "", { attachments: [{ content_type: "voice", asr_refer_text: "/forget all" }] });
  const quoted = quote("");
  quoted.msg_elements[0].attachments = [photo];
  await turn(3, "What do you see?", quoted);
  await turn(4, "/vision off");
  await turn(5, "hi", { attachments: [photo] });
  assert.equal(log.downloads, 2);
  assert.deepEqual(log.calls.map(c => c.model), ["vision", "chat", "vision"]);
  assert.equal(log.files.length, 0);
  assert.doesNotMatch(JSON.stringify(await qq.load()), /qpic|private=1|base64/);
  await assert.rejects(downloadQQImage({ url: "https://qpic.cn.invalid/t" }));
  await assert.rejects(downloadQQImage({ url: "http://cdn.qpic.cn/t" }));
  assert.equal(qqTurn(msg(6, "/draw a cat", { message_type: 102 }), []).input.error.includes("plain text"), true);
});

test("QQ opt-in check-ins run twice with no WeChat fallback", async t => {
  const { qq, turn, log } = setup(t);
  const morning = Date.parse("2026-12-16T00:00:00Z");
  await turn(1, "/status");
  await qq.chat.remind(await qq.load(), morning);
  assert.equal(log.sent.length, 1);
  await turn(2, "/resume");
  for (const now of [morning, morning, morning + 13 * 3600000]) await qq.chat.remind(await qq.load(), now);
  assert.equal(log.sent.length, 4);
  assert.ok(log.sent.slice(-2).every(x => !x.msg_id && x.content));
  assert.equal(log.calls.length, 0);
});

test("QQ gateway identifies, ignores groups, orders concurrent events and resumes", async t => {
  const { qq, log } = setup(t);
  let socket;
  class MockSocket extends EventTarget {
    sent = [];
    constructor() { super(); socket = this; }
    send(s) { this.sent.push(JSON.parse(s)); }
    close() {}
    push(packet) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(packet) })); }
  }
  t.mock.property(globalThis, "WebSocket", MockSocket);
  const stop = () => { socket.push({ op: 7 }); clearTimeout(qq.reconnect); };
  t.after(stop);
  await qq.connect();
  socket.push({ op: 10, d: { heartbeat_interval: 45000 } });
  assert.equal(socket.sent[0].d.intents, 1 << 25);
  socket.push({ op: 0, t: "READY", s: 1, d: { session_id: "session" } });
  socket.push({ op: 0, t: "GROUP_AT_MESSAGE_CREATE", s: 2, d: msg(1, "skip") });
  await qq.chat.storage.put("state",{...await qq.load(),notes:[{kind:"manual",quote:"apples",id:1}]});
  [1,2,3].forEach(id => socket.push({ op: 0, t: "C2C_MESSAGE_CREATE", s: id + 2,
    d: msg(id, id === 1 ? "/remember apples" : "/memory") }));
  await qq.serial;
  assert.equal(log.sent.length, 3);
  assert.match(log.sent[2].content, /apples/);
  stop();
  await qq.connect();
  socket.push({ op: 10, d: {} });
  assert.equal(socket.sent[0].op, 6);
  assert.equal(socket.sent[0].d.seq, 5);
});

test("QQ is disabled with missing or invalid configuration", async t => {
  const { ctx, env, log } = setup(t);
  for (const raw of [undefined, "{", "{}"]) {
    const chat = new EnglishChat(ctx, { ...env, QQ_CONFIG: raw });
    await chat.fetch();
  }
  assert.equal(log.tokens, 0);
});

test("a QQ burst is one inference, one note and three quotable texts with stable sequence IDs", async t => {
  const { qq, log, turn } = setup(t);
  log.response = "Whoa!\n\nThat sounds fun.\n\nKeep me posted!\n[[STICKER:yay]]";
  const sent = [];
  let fail = true;
  qq.api.send = async (owner, id, text, seq) => {
    sent.push([id, seq, text]);
    if (seq === 2 && fail) { fail = false; throw new Error("offline"); }
    return "out-" + seq;
  };
  qq.incoming(msg(1, "I love opera."));
  qq.incoming(msg(2, "Opening night!"));
  qq.incoming(msg(2, "Opening night!"));
  qq.incoming(msg(3, "secret", { author: { user_openid: "other" } }));
  await qq.serial;
  assert.deepEqual(sent.map(([id,seq]) => [id,seq]), [1,2,2,3,4].map(seq => ["2",seq]));
  assert.equal(log.calls.length, 1);
  assert.equal(log.calls[0].messages.at(-1).content, "I love opera.\nOpening night!");
  const state = await qq.load();
  assert.equal(state.notes.length, 1);
  assert.deepEqual(state.history.map(m => m.id), ["1","2","out-1","out-2","out-3"]);
  await turn(1, "I love opera.");
  await turn(2, "Opening night!");
  assert.equal(log.calls.length, 1);
  log.response = "Of course.";
  await turn(4, "Explain", quote("", "out-2"));
  assert.equal(JSON.parse(log.calls.at(-1).messages.at(-1).content).qqQuote.text, "That sounds fun.");
});

test("a new message interrupts unsent QQ bubbles without saving the unsent text", async t => {
  const { qq, log } = setup(t);
  log.response = "Okay!\n\nExtra thought.";
  const sent = [];
  let completed;
  const arrived = new Promise(resolve => { completed = resolve; });
  qq.api.send = async (owner, id, text) => {
    sent.push(text);
    if (id === "1") {
      log.response = "Oh!";
      qq.incoming(msg(2, "Something else."));
      completed();
    }
    return id;
  };
  qq.incoming(msg(1, "Hi"));
  await arrived;
  await qq.serial;
  assert.deepEqual(sent, ["Okay!", "Oh!"]);
  assert.doesNotMatch(JSON.stringify((await qq.load()).history), /Extra thought/);
});
