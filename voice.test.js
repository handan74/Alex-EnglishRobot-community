import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { encode } from "silk-wasm";
import { audioUrl, recording } from "./voice.js";
import { voiceNote } from "./voice-note.js";
import { downloadQQBytes } from "./qq-api.js";
import { readMessage } from "./multimodal.js";
import { EnglishChat } from "./worker.js";

const pcm = Buffer.alloc(32000);
for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(9000 * Math.sin(i * 0.16)), i * 2);
const silk = Buffer.from((await encode(pcm, 16000)).data);
const wavUrl = await audioUrl(silk);
const wav = Buffer.from(wavUrl.split(",")[1], "base64");
const key = Buffer.alloc(16, 47);
const cipher = createCipheriv("aes-128-ecb", key, null);
const encrypted = Buffer.concat([cipher.update(silk), cipher.final()]);
const media = { aes_key: key.toString("base64"), encrypt_query_param: "secretparam" };
const wechat = text => readMessage([{ type: 3, voice_item: { text, media } }]);
const preview = "https://qqbot.ugcimg.cn/uservoice/private-preview.wav";
const original = "https://multimedia.nt.qq.com.cn/private-original";

function setup(t) {
  const saved = new Map();
  const snapshots = [];
  const storage = {
    get: async k => structuredClone(saved.get(k)),
    put: async (k,v) => { saved.set(k, structuredClone(v)); snapshots.push(JSON.stringify(v)); }
  };
  const chat = new EnglishChat({ storage }, {
    MODEL: "text", AUDIO_MODEL: "audio-example", API_BASE: "https://model.invalid/v1", API_KEY: "mock-key",
    QQ_CONFIG: JSON.stringify({ appId: "123456", appSecret: "unused", owner: "me" })
  });
  const state = { seen: [], history: [], notes: [] };
  const log = { downloads: [], calls: [], sent: [], response: "Sounds fun!" };
  chat.send = chat.qq.chat.send = async (_, text) => { log.sent.push(text); return "reply"; };
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const { hostname, pathname } = new URL(url);
    if (hostname !== "model.invalid") {
      log.downloads.push(url);
      if (opts.headers || opts.redirect !== "manual") throw new Error("unsafe request");
      if (hostname === "novac2c.cdn.weixin.qq.com") return new Response(encrypted);
      if (url === preview) return log.expired ? new Response(null, {status: 302}) : new Response(wav);
      if (url === original) return new Response(silk);
      throw new Error("unexpected download");
    }
    const body = JSON.parse(opts.body);
    log.calls.push({ pathname, body });
    if (pathname === "/v1/responses") {
      if (log.fail) return new Response("sensitive upstream error", {status: 415});
      return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: log.response }] }] });
    }
    return Response.json({ choices: [{message: {content: "Tell me more!"}}] });
  });
  t.after(() => {
    const stored = snapshots.join("\n");
    assert.doesNotMatch(stored, /data:audio|secretparam|private-preview|private-original|mock-key|upstream error/);
    assert.ok(!stored.includes(media.aes_key) && !stored.includes(wavUrl.slice(30,120)));
  });
  const qq = (id, text) => chat.qq.handle({ id, author: { user_openid: "me" }, attachments: [
    { content_type: "voice", asr_refer_text: text, voice_wav_url: preview, url: original }
  ] });
  return { chat, state, log, qq, saved };
}

test("encrypted WeChat SILK reaches Responses as WAV with shared context and a single speaking cue", async t => {
  const { chat, state, log } = setup(t);
  state.shared = true;
  state.history.push({ role: "user", platform: "QQ", content: "I went hiking." });
  await chat.processMessage(state, wechat("I love camping"), "wx1", {type: 3});
  assert.equal(log.calls.length, 1);
  const { pathname, body } = log.calls[0];
  assert.equal(pathname, "/v1/responses");
  assert.equal(body.model, "audio-example");
  assert.equal(body.store, false);
  assert.match(body.instructions, /one friendly speaking tip/);
  assert.match(body.instructions, /No coaching for non-English/);
  assert.equal(body.input[0].content, "I went hiking.");
  assert.deepEqual(body.input.at(-1).content[0], { type: "input_audio", audio_url: wavUrl });
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.length, 32044);
  assert.equal(state.history.at(-2).content, "I love camping");
  assert.match((await chat.reply(state, "/voice")).text, /Last: audio processed/);
});

test("SILK conversion preserves a full minute and rejects longer clips without truncation",async()=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const minute=Buffer.concat(Array(2500).fill(frame));
  const note=await voiceNote(minute);
  assert.equal(note.duration,60000);
  await assert.rejects(voiceNote(Buffer.concat([minute,frame])),/duration/);
});

test("voice replies skip private speech and speak only the visible response, never a note",async t=>{
  const { chat, state, log }=setup(t);
  const calls=[];
  chat.env.AI={run:async(_,body)=>{calls.push(body.text);return new Response("ID3audio").body}};
  chat.upload=async()=>({type:4});
  chat.sendItem=async()=>{};
  await chat.reply(state,"/voice replies");
  log.response="[[SPEAK]]\n[[PRIVATE]] Got it!";
  await chat.processMessage(state,wechat("Hello"),"private",{type:3});
  assert.equal(calls.length,0);
  log.response='[[SPEAK]]\nSounds fun!\n[[MEMORY]] [{"kind":"interest","quote":"I love camping"}]';
  await chat.processMessage(state,wechat("I love camping"),"normal",{type:3});
  assert.deepEqual(calls,["Sounds fun!"]);
  assert.ok(!JSON.stringify(state).includes("[[SPEAK]]"));
});

test("QQ prioritizes WAV, supports missing ASR, skips learning and ignores duplicates", async t => {
  const { chat, log, qq } = setup(t);
  log.response = 'That sounds fun!\n[[MEMORY]] [{"kind":"interest","quote":"I love camping"}]';
  await qq("one");
  await qq("one");
  assert.deepEqual(log.downloads, [preview]);
  assert.equal(log.calls.length, 1);
  assert.equal(log.calls[0].body.input.at(-1).content[0].audio_url, wavUrl);
  assert.doesNotMatch(log.calls[0].body.instructions, /\[\[MEMORY\]\]/);
  assert.deepEqual(log.sent, ["That sounds fun!"]);
  const state = await chat.qq.load();
  assert.equal(state.lastVoice, "audio processed");
  assert.deepEqual(state.history, []);
  assert.equal(state.notes?.length || 0, 0);
});

test("QQ does not follow redirects and falls back to the original SILK", async t => {
  const { chat, log, qq } = setup(t);
  log.expired = true;
  await qq("two", "/voice off");
  assert.deepEqual(log.downloads, [preview, original]);
  assert.equal(log.calls[0].body.input.at(-1).content[0].audio_url, wavUrl);
  assert.ok(!(await chat.qq.load()).voiceOff);
});

test("quoting a QQ voice message uses only its transcript", async t => {
  const { chat, log } = setup(t);
  await chat.qq.handle({
    id: "quoted", author: { user_openid: "me" }, content: "Was it clear?", message_type: 103,
    msg_elements: [{ attachments: [{ content_type: "voice", voice_wav_url: preview, asr_refer_text: "Hello" }] }]
  });
  assert.deepEqual(log.downloads, []);
  assert.equal(log.calls[0].pathname, "/v1/chat/completions");
  assert.match(log.calls[0].body.messages[0].content, /Never claim to hear/);
  assert.doesNotMatch(JSON.stringify(log.calls), /private-preview/);
});

test("a restart during a paid audio request leaves a no-retry checkpoint", async t => {
  const { chat, state, log } = setup(t);
  let checkpoint;
  chat.storage.put = async (_, value) => { checkpoint ??= structuredClone(value); };
  await chat.processMessage(state, wechat("Hello"), "same", { type: 3 });
  assert.equal(checkpoint.pending.id, "same");
  assert.doesNotMatch(JSON.stringify(checkpoint), /secretparam|audio_url|Hello/);
  await chat.processMessage(checkpoint, wechat("Hello"), "same", { type: 3 });
  assert.match(log.sent.at(-1), /interrupted/);
  assert.equal(log.calls.length, 1);
  assert.equal(log.downloads.length, 1);
});

test("voice settings are per chat, text only and take effect before download", async t => {
  const { chat, state, log, qq } = setup(t);
  await chat.reply(state, "/voice off");
  const input = wechat("/voice on");
  await chat.reply(state, input.text, input);
  assert.equal(state.voiceOff, true);
  assert.equal(log.calls[0].pathname, "/v1/chat/completions");
  assert.match((await chat.reply(state, "", wechat())).text, /transcript mode/);
  assert.equal(log.downloads.length, 0);
  await qq("three", "Hello");
  assert.deepEqual(log.downloads, [preview]);
  await chat.reply(state, "/voice on");
  await chat.reply(state, "Hi", wechat("Hi"));
  assert.equal(state.lastVoice, "audio processed");
});

test("failed audio requests disclose transcript fallback without leaking upstream errors", async t => {
  const { chat, state, log } = setup(t);
  log.fail = true;
  const reply = await chat.reply(state, "Hi", wechat("Hi"));
  assert.match(reply.text, /only got the transcript/);
  assert.match(log.calls[1].body.messages[0].content, /Never claim to hear/);
  assert.equal(state.lastVoice, "audio HTTP 415");
  assert.match((await chat.reply(state, "", wechat())).text, /no transcript/);
  assert.equal(log.calls.length, 3);
  assert.doesNotMatch(JSON.stringify(log.calls[1]), /audio_url|secretparam/);
});

test("private speech and transcript opt-outs leave neither side in history", async t => {
  const { chat, state, log } = setup(t);
  for (const text of ["Don't remember this", "My password is private", "I like hiking"]) {
    if (text === "I like hiking") log.response = "[[PRIVATE]] Got it!";
    await chat.processMessage(state, wechat(text), text.slice(0,1), {type: 3});
  }
  assert.equal(log.sent.at(-1), "Got it!");
  assert.deepEqual(state.history, []);
  assert.deepEqual(state.notes, []);
});

test("delivery retry uses a saved response without uploading audio again", async t => {
  const { chat, state, log, saved } = setup(t);
  const send = chat.send;
  chat.send = async () => { throw new Error("offline"); };
  await assert.rejects(chat.processMessage(state, wechat("Great"), "one", {type: 3}), /offline/);
  chat.send = send;
  await chat.processMessage(saved.get("state"), {}, "one", {});
  assert.equal(log.calls.length, 1);
  assert.equal(log.downloads.length, 1);
  assert.deepEqual(log.sent, ["Sounds fun!"]);
});

test("invalid or oversized recordings and untrusted hosts are rejected", async t => {
  const { log } = setup(t);
  for (const bytes of [Buffer.alloc(32), Buffer.alloc(4194305), Buffer.from("#!SILK_V3\xff\x07oops","latin1"), silk.subarray(0, -1)]) {
    await assert.rejects(audioUrl(bytes));
  }
  for (const url of ["https://qqbot.ugcimg.cn.invalid/a", "http://cdn.qpic.cn/a", "https://user@cdn.qpic.cn/a"]) {
    await assert.rejects(downloadQQBytes({url}));
  }
  assert.equal(await recording({recording: [{media: {full_url: "https://cdn.weixin.qq.com.invalid/a"}}]}), undefined);
  assert.deepEqual(log.downloads, []);
});
