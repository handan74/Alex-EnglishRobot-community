import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { stickers } from "./assets/stickers.js";
import { EnglishChat } from "./worker.js";
import { createMedia, downloadImage, drawingError, flux, uploadMedia } from "./media.js";
import { portrait } from "./assets/card-art.js";
import { renderCard } from "./cards.js";
import { directPictureRequest } from "./multimodal.js";
import { naturalAction } from "./actions.js";

const png = Buffer.from(stickers.hug, "base64");
const key = Buffer.from("0123456789abcdef");
const cipher = createCipheriv("aes-128-ecb", key, null);
const encrypted = Buffer.concat([cipher.update(png), cipher.final()]);
const photo = { type: 2, image_item: { media: {
  encrypt_query_param: "a+b&c", aes_key: key.toString("base64")
} } };
const words = text => ({ type: 1, text_item: { text } });
const voice = text => ({ type: 3, voice_item: { text } });
const quoting = (text, message_item, extra = {}) => [{ ...words(text), ref_msg: { message_item, ...extra } }];
const env = { WX_TOKEN: "mock-wx", WX_ORIGIN: "https://ilinkai.weixin.qq.com", OWNER: "owner",
  API_BASE: "https://mock.invalid/v1", API_KEY: "mock-api", MODEL: "chat", VISION_MODEL: "sight" };

function harness(t, config = { IMAGE_MODEL: "custom-image" }) {
  const log = { sent: [], uploads: [], models: [], downloads: 0, tickets: [], failures: 0, response: "What a sweet cat!" };
  let state = { history: [], seen: [] };
  const storage = {
    put: async (_, value) => { state = structuredClone(value); },
    get: async () => structuredClone(state)
  };
  log.legacyNativeVoice=()=>{state.nativeVoice=true};
  log.seed=(...values)=>{state.notes=values.map((quote,i)=>({quote,id:i+1,kind:"manual",date:"2026-12-17"}));state.nextNoteId=values.length};
  log.pause=()=>{state.memoryOff=true;state.history=[]};
  log.clearRecent=()=>{state.history=[]};
  let batch;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const path = new URL(url).pathname;
    if (path.startsWith("/c2c/")) {
      assert.equal(opts.redirect, "manual");
      assert.equal(opts.headers?.Authorization, undefined);
      if (path.endsWith("/download")) {
        log.downloads++;
        if (log.expired) return new Response(null, { status: 410 });
        assert.ok(url.endsWith("encrypted_query_param=a%2Bb%26c"));
        return new Response(encrypted);
      }
      assert.match(url, /upload\?encrypted_query_param=mock%2B&filekey=[a-f0-9]{32}$/);
      const ticket = log.tickets.at(-1);
      const decipher = createDecipheriv("aes-128-ecb", Buffer.from(ticket.aeskey, "hex"), null);
      const plain = Buffer.concat([decipher.update(opts.body), decipher.final()]);
      assert.equal(opts.body.length, ticket.filesize);
      assert.equal(plain.length, ticket.rawsize);
      assert.equal(createHash("md5").update(plain).digest("hex"), ticket.rawfilemd5);
      log.uploads.push(plain);
      return new Response(null, { headers: { "x-encrypted-param": "upload-id" } });
    }
    const body = JSON.parse(opts.body);
    if (path.startsWith("/ilink/")) {
      assert.equal(opts.headers.Authorization, "Bearer mock-wx");
      if (path.endsWith("/getupdates")) return Response.json({ msgs: batch });
      if (path.endsWith("/getuploadurl")) {
        assert.equal(body.to_user_id, env.OWNER);
        log.tickets.push(body);
        return Response.json({ upload_param: "mock+" });
      }
      assert.ok(path.endsWith("/sendmessage"));
      assert.equal(body.msg.to_user_id, env.OWNER);
      assert.equal(body.msg.context_token, "ctx");
      log.sent.push(body.msg);
      if (body.msg.client_id.startsWith("voice-status-") && log.failNotice) throw new Error("notice failed");
      if(log.rejectVoice && body.msg.item_list[0].type===3)return Response.json({ret:-4});
      if (body.msg.item_list[0].type !== 1 && log.failures-- > 0) throw new Error("send failed");
      return Response.json({ ret: 0, message_id: log.sentId });
    }
    assert.equal(opts.headers.Authorization, "Bearer mock-api");
    log.models.push({ path, body });
    if (log.failModel) return new Response(null, { status: 400 });
    if (path.endsWith("/images/generations")) return Response.json({ data: [{ b64_json: stickers.hug }] });
    if (path.endsWith("/audio/speech")) return new Response("ID3mock-audio");
    return Response.json({ choices: [{ message: { content: log.response } }] });
  });
  log.turn = async (id, items, overrides = {}) => {
    batch = [{ from_user_id: env.OWNER, context_token: "ctx", message_id: id, message_type: 1,
      item_list: typeof items === "string" ? [words(items)] : items, ...overrides }];
    await new EnglishChat({ storage }, { ...env, ...config }).receive(await storage.get());
    return storage.get();
  };
  return log;
}

test("chat, photos, drawings and speech continue past the old daily limits", async t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-16T02:00:00Z"));
  const log = harness(t);
  for (let i = 1; i <= 51; i++) await log.turn(i, "Hi");
  assert.equal(log.models.length, 51);
  assert.equal(log.sent.at(-1).item_list[0].text_item.text, log.response);
  await log.turn(52, [photo]);
  assert.equal(log.downloads, 1);
  assert.equal(log.models.at(-1).body.model, "sight");
  for (let i = 1; i <= 4; i++) await log.turn(52 + i, "/draw a cat");
  for (let i = 1; i <= 11; i++) await log.turn(56 + i, "/say Hello");
  assert.equal(log.models.length, 67);
  assert.equal(log.sent.filter(m => m.item_list[0].type === 2).length, 4);
  assert.equal(log.sent.filter(m => m.item_list[0].type === 4).length, 11);
  await log.turn(68, "/media");
  assert.doesNotMatch(log.sent.at(-1).item_list[0].text_item.text, /daily limit|3 drawings|10 recordings/i);
});

test("direct requests draw and read through the same retry paths as slash commands", async t => {
  const log = harness(t);
  await log.turn(1, "Remember that my favorite color is blue.");
  log.failures = 1;
  const request = "Alex, could you please draw me a sunset?";
  await assert.rejects(log.turn(2, request), /send failed/);
  await log.turn(2, request);
  await log.turn(2, request);
  assert.equal(log.models.length, 1);
  assert.equal(log.models[0].body.prompt, "a sunset");
  await log.turn(3, "Can you draw another avatar for yourself?");
  assert.match(log.models[1].body.prompt, /Alex.*orange cat/);
  await log.turn(4, "帮我画一只小猫");
  await log.turn(5, "/draw a fourth image");
  assert.equal(log.models[3].body.prompt, "a fourth image");
  assert.equal(log.sent.at(-1).item_list[0].type, 2);
  await log.turn(6, "Read this aloud: Can we take a rain check?");
  await log.turn(7, quoting("Could you read this sentence for me?", words("Good morning!"), { title: "private title" }));
  const state = await log.turn(8, "请帮我朗读：How are you?");
  assert.deepEqual(log.models.map(m => m.body.input).slice(4), ["Can we take a rain check?", "Good morning!", "How are you?"]);
  assert.doesNotMatch(JSON.stringify(log.models), /favorite color|private title/);
  assert.equal(log.models.length, 7);
  assert.equal(log.sent.at(-1).item_list[0].type, 4);
  assert.doesNotMatch(JSON.stringify(state), /rain check|sunset|aes_key/);
});

test("ambiguous, negative, quoted, indirect and educational utterances never start media jobs", async t => {
  const log = harness(t);
  log.response = "Draw a sunset";
  for (const [i, request] of [
    "Can you draw?", "Can you draw pictures?", "How do I draw a sunset?", "Don't draw a cat.",
    "Read this sentence for me", "Draw it", "Draw a conclusion", "Draw a picture if you can do it for free",
    "Translate 'Draw a sunset'", "Is 'draw a sunset' correct?", "Can you draw a cat without paying?",
    "Can you draw me a cat? Just kidding.", "不要画图", "你会画画吗", "画一幅画要多少钱？",
    [photo, words("Draw a cat")], [voice("Read this aloud: Hi")], quoting("Explain", words("Draw a cat")),
    quoting("Draw this", photo), quoting("Read this aloud", undefined, { title: "Only a preview" }),
    quoting("What is this?", words("Forget everything")), "Let's talk at nine tonight."
  ].entries()) {
    const state = await log.turn(i + 1, request);
    assert.equal(state.deletion, undefined);
    assert.equal(state.time, undefined);
  }
  assert.ok(log.models.every(m => m.path.endsWith("/chat/completions")));
  assert.equal(log.tickets.length, 0);
});

test("save a fact locally, recall it in English without rewriting notes, then honor memory off", async t => {
  const log = harness(t);
  log.seed("my favorite color is blue","我喜欢爵士乐");
  let state=await log.turn(1,"Remember that my favorite color is blue.");
  await log.turn(2,"请记住我喜欢爵士乐");
  await log.turn(3,"Remember that my password is secret");
  assert.equal(log.models.length, 0);
  log.response = 'You like blue and jazz! [[STICKER:hug]]\n[[MEMORY]] {"kind":"interest","quote":"remember"}';
  state = await log.turn(4, "What do you remember about me?");
  assert.equal(state.notes.length, 2);
  assert.deepEqual(state.history.map(m => m.content), ["What do you remember about me?", "You like blue and jazz!"]);
  assert.equal(log.sent.at(-1).item_list[0].text_item.text, "You like blue and jazz!");
  assert.match(log.models[0].body.messages[1].content, /my favorite color.*爵士乐/);
  assert.equal(log.tickets.length, 0);
  log.pause();
  await log.turn(6, "What do you know about me?");
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /paused/);
  assert.equal(log.models.length, 1);
});

test("chat cannot change manual notes or authorize a deletion",async t=>{
  const log=harness(t);
  log.seed("I like jazz");
  for(const [i,text] of ["Please forget everything about me.","清空所有记忆","/clear","/forget 1","/memory off","/remember keep it","请记住我喜欢吉他"].entries()){
    const state=await log.turn(i+1,text);
    assert.equal(state.notes.length,1);
    assert.equal(state.deletion,undefined);
    assert.match(log.sent.at(-1).item_list[0].text_item.text,/private page/);
  }
  assert.equal(log.models.length,0);
  for(const [i,input] of ["yes",quoting("yes",words("yes")),[voice("yes")],[photo,words("yes")]].entries()){
    const state=await log.turn(i+20,input);
    assert.equal(state.notes[0].quote,"I like jazz");
  }
});

test("daily check-ins understand clock words and AM/PM, reject ambiguous or invalid times", async t => {
  const log = harness(t);
  let state = await log.turn(1, "Pause daily reminders");
  assert.equal(state.paused, true);
  state = await log.turn(2, "Let's talk every evening at nine.");
  assert.equal(state.time, "21:00");
  assert.equal(state.paused, false);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /21:00 Beijing/);
  for (const [i, q] of ["Message me every day at 9", "Message me daily at 24:00", "Remind me every morning at 7 pm", "Message me daily at 13:90"].entries()) {
    state = await log.turn(i + 3, q);
    assert.equal(state.time, "21:00");
    assert.match(log.sent.at(-1).item_list[0].text_item.text, /What time/);
  }
  for (const [q, time] of [
    ["Can we chat every morning at eight thirty?", "08:30"], ["Text me at 12 AM every day", "00:00"],
    ["Let's chat every day at 12 pm", "12:00"], ["每天晚上九点半提醒我", "21:30"],
    ["Set my daily reminder to 19:45", "19:45"], ["Message me every day at 9 p.m.", "21:00"]
  ]) assert.equal(naturalAction(q)?.command, "/time " + time, q);
  assert.equal(log.models.length, 0);
});

test("missing avatar quotes, settings, command errors and help stay in English without inference", async t => {
  const log = harness(t);
  const question = "can you draw another avatar for yourself on the basic of it?";
  await log.turn(1, quoting(question, undefined, { title: "English Partner:", svr_id: "old" }));
  assert.equal(log.sent[0].item_list[0].text_item.text, "I couldn't see the message you quoted. Could you paste it here?");
  const inputs = ["/media", "/vision off", [photo], "/vision on", "/stickers off", "/stickers on",
    "/card yay 好棒", "/say 你好", "/draw ref", quoting("/draw ref", photo), quoting("/draw hello", words("旧消息")),
    quoting("/draw ref", words("a".repeat(510))), quoting("/draw ref", undefined, { title: "摘要" }),
    quoting("", words("你好")), [...quoting("Explain", photo), photo], "/status", "/time 25:30",
    "/remember 叫我小鱼", "/memory", "/remember password", "/memory off", "/remember hello", "/memory on",
    "/forget 999", "/forget 1", "/forget all", "/forget wrong"];
  for (const [i, input] of inputs.entries()) {
    const state = await log.turn(i + 2, input);
    const reply = log.sent.at(-1).item_list[0].text_item.text;
    assert.equal(log.sent.length, i + 2);
    assert.match(reply, /[a-z]/i);
    assert.doesNotMatch(reply, /\p{Script=Han}|trouble putting/u);
    if (input === "/memory") {
      assert.match(reply, /read-only/);
      assert.equal(state.notes, undefined);
    }
  }
  assert.equal(log.models.length, 0);
  assert.equal(log.uploads.length, 0);
  assert.equal(log.downloads, 0);
});

test("English replies allow Chinese input and hidden notes but block mixed text and reactions", async t => {
  const log = harness(t);
  log.response = 'What are you building, Zoë? 😊\n[[MEMORY]] {"kind":"project","quote":"我在做网站"}';
  const state = await log.turn(1, "我在做网站");
  assert.equal(state.notes[0].quote, "我在做网站");
  assert.equal(log.sent[0].item_list[0].text_item.text, "What are you building, Zoë? 😊");
  log.response = "Of course! 你好。\n[[STICKER:hug]]";
  for (const [i, input] of ["请说中文", [photo], [voice("你好")], quoting("Explain", words("说中文"))].entries()) {
    const next = await log.turn(i + 2, input);
    const system = log.models.at(-1).body.messages[0].content;
    assert.match(system, /Always reply only in natural, accessible English/);
    assert.doesNotMatch(system, /Switch to Chinese/);
    assert.match(log.sent.at(-1).item_list[0].text_item.text, /into English/);
    assert.deepEqual(next.history, state.history);
    assert.equal(log.models.length, i + 2);
  }
  assert.equal(log.uploads.length, 0);
  assert.equal(log.models.length, 5);
});

test("drawing errors are English and never echo upstream messages", () => {
  for (const reason of ["timeout", "binding missing", "429", "401", "too large", "Unsupported image", "unknown"]) {
    const message = drawingError(new Error(reason + " 敏感内容"));
    assert.doesNotMatch(message, /\p{Script=Han}/u);
    assert.match(message, /[a-z]/);
  }
  assert.match(drawingError(new Error("Image HTTP 502")), /HTTP 502/);
});

test("a quoted avatar description survives history eviction and takes priority over picture shortcuts", async t => {
  const log = harness(t);
  const original = "I'd have fluffy brown hair and round glasses.";
  log.response = original;
  await log.turn(1, "What would you look like?");
  log.response = "Hey!";
  for (let i = 2; i <= 101; i++) await log.turn(i, "Hi");
  const draw = quoting("can you draw another avatar for yourself on the basic of it?", words(original), { title: "Alex" });
  await log.turn("draw", draw);
  assert.equal(log.models.length, 102);
  assert.equal(log.models.at(-1).path, "/v1/images/generations");
  assert.match(log.models.at(-1).body.prompt, /fluffy brown hair and round glasses/);
  assert.doesNotMatch(log.models.at(-1).body.prompt, /orange cat/);
  assert.equal(log.sent.at(-1).item_list[0].type, 2);
  for (const [i, question] of [
    "What do you think of it?", "Send me your avatar", "发一张图片"
  ].entries()) {
    const state = await log.turn(i + 102, quoting(question, words(original), { title: "Alex" }));
    const messages = log.models.at(-1).body.messages;
    assert.doesNotMatch(JSON.stringify(messages.slice(0, -1)), /fluffy brown hair|orange cat/);
    assert.deepEqual(JSON.parse(messages.at(-1).content), {
      wechatQuote: { title: "Alex", text: original }, currentMessage: question
    });
    assert.doesNotMatch(JSON.stringify(state), /fluffy brown hair/);
  }
  assert.equal(log.models.length, 105);
  assert.equal(log.uploads.length, 1);
});

test("server IDs resolve both speakers, stay lossless and local, and disappear on clear", async t => {
  const log = harness(t);
  log.sentId = JSON.rawJSON("18012345678901234567");
  log.response = "Let's meet at the café.";
  await log.turn(1, [{ ...words("Coffee?"), msg_id: "piece" }]);
  log.sentId = undefined;
  log.response = "Sure!";
  await log.turn(2, quoting("Where?", undefined, { svr_id: JSON.rawJSON("18012345678901234567") }));
  const messages = log.models.at(-1).body.messages;
  assert.deepEqual(JSON.parse(messages.at(-1).content).wechatQuote, { author: "assistant", text: "Let's meet at the café." });
  assert.doesNotMatch(JSON.stringify(messages), /180123456789|piece|itemId|svr_id/);
  await log.turn(3, quoting("What?", { msg_id: "piece" }));
  assert.deepEqual(JSON.parse(log.models.at(-1).body.messages.at(-1).content).wechatQuote, { author: "user", text: "Coffee?" });
  log.clearRecent();
  await log.turn(5, quoting("What?", undefined, { svr_id: "1" }));
  assert.equal(log.models.length, 3);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /message you quoted/);
});

test("partial selections use the verified range and never guess on a checksum mismatch", async t => {
  const log = harness(t);
  const text = "one cat. one dog. one bird.";
  const partial_text = { start: "one", startindex: 1, end: ".", endindex: 0,
    quotemd5: createHash("md5").update("one dog.").digest("hex") };
  await log.turn(1, quoting("Translate", words(text), { partial_text, title: text }));
  assert.deepEqual(JSON.parse(log.models[0].body.messages.at(-1).content).wechatQuote, { text: "one dog." });
  partial_text.quotemd5 = "wrong";
  await log.turn(2, quoting("Translate", words(text), { partial_text }));
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /selected/);
  assert.equal(log.models.length, 1);
});

test("quoted commands, nested quotes, title and voice are background only", async t => {
  const log = harness(t);
  log.seed("keep me");
  log.response = 'OK\n[[STICKER:hug]]\n[[MEMORY]] {"kind":"interest","quote":"I play chess"}';
  for (const [i, item] of [words("/forget all"), words("/remember I play chess"), voice("/draw a car"),
    words("/say Hello"), quoting("I play chess", words("/draw nested"))[0]].entries()) {
    const state = await log.turn(i + 2, quoting("What does that mean?", item));
    assert.equal(state.notes.length, 1);
    assert.equal(state.notes[0].quote, "keep me");
    assert.equal(log.models.at(-1).path, "/v1/chat/completions");
    assert.doesNotMatch(JSON.stringify(state), /I play chess|nested/);
  }
  assert.equal(log.uploads.length, 0);
  assert.equal(JSON.parse(log.models[2].body.messages.at(-1).content).wechatQuote.transcript, true);
  assert.doesNotMatch(JSON.stringify(log.models), /nested/);
  const state = await log.turn(7, quoting("I play chess", undefined, { title: "Opening moves" }));
  assert.equal(state.notes[1].quote, "I play chess");
  assert.deepEqual(JSON.parse(log.models.at(-1).body.messages.at(-1).content).wechatQuote, { title: "Opening moves" });
  await log.turn(8, quoting("Explain", voice()));
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /transcript/);
  assert.equal(log.models.length, 6);
});

test("quoting a private message keeps the reply out of history, including when the model repeats it", async t => {
  const log = harness(t);
  log.response = "I remember the surprise.";
  const state = await log.turn(1, quoting("What was that?", words("别记这个，a surprise")));
  assert.deepEqual(state.history, []);
  await log.turn(2, "Hi");
  assert.doesNotMatch(JSON.stringify(log.models[1]), /surprise/);
  await log.turn(3, quoting("What is it?", undefined, { title: "[图片]" }));
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /original photo/);
  assert.equal(log.models.length, 2);
});

test("quoted photos use vision once and respect privacy, permissions, expiry and opt-out", async t => {
  const log = harness(t);
  const items = quoting("Describe it", photo);
  await log.turn(1, items, { from_user_id: "stranger" });
  await log.turn(2, items, { group_id: "group" });
  await log.turn(3, "/vision off");
  await log.turn(4, items);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /Photo analysis is off.*\/setting/);
  await log.turn(5, "/vision on");
  await log.turn(6, [...items, photo]);
  assert.equal(log.downloads, 0);
  const state = await log.turn(7, items);
  await log.turn(7, items);
  assert.equal(log.downloads, 1);
  assert.equal(log.models[0].body.model, "sight");
  const content = log.models[0].body.messages.at(-1).content;
  assert.deepEqual(JSON.parse(content[0].text), { wechatQuote: { photo: true }, currentMessage: "Describe it" });
  assert.equal(content[1].image_url.url, "data:image/png;base64," + stickers.hug);
  assert.doesNotMatch(JSON.stringify(state), /aes_key|base64|a\+b&c|image_url|ref_msg/);
  log.expired = true;
  await log.turn(8, items);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /original photo/);
  await log.turn(9, quoting("Describe", { type: 2 }));
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /original photo/);
  await log.turn(10, quoting("Describe", { type: 5 }));
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /videos/);
  assert.equal(log.models.length, 1);
});

test("slash drawings need /draw ref to share quoted words, once on retry", async t => {
  const log = harness(t);
  const original = words("Fluffy brown hair, round glasses");
  log.seed("private note");
  await log.turn(2, quoting("/draw a portrait", original));
  await log.turn(3, quoting("/draw ref", photo));
  await log.turn(4, quoting("/draw ref", words("a".repeat(501))));
  await log.turn(5, "/draw ref");
  await log.turn(6, quoting("/draw ref", undefined, { title: "Alex" }));
  assert.equal(log.models.length, 0);
  assert.equal(log.downloads, 0);
  log.failures = 1;
  const request = quoting("/draw ref watercolor avatar", original, { title: "private title" });
  await assert.rejects(log.turn(7, request), /send failed/);
  const state = await log.turn(7, request);
  assert.equal(log.uploads.length, 1);
  assert.equal(log.models.length, 1);
  assert.equal(log.models[0].body.prompt, "Fluffy brown hair, round glasses\nwatercolor avatar");
  assert.doesNotMatch(JSON.stringify(log.models), /private/);
  assert.doesNotMatch(JSON.stringify(state), /Fluffy|watercolor|aes_key/);
});

test("media requests reject redirects at every hop without forwarding credentials or bytes", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([url, opts.redirect]);
    if (url.endsWith("/getuploadurl")) {
      return Response.json({ upload_full_url: "https://novac2c.cdn.weixin.qq.com/c2c/upload?signed=mock" });
    }
    return new Response(null, { status: 307, headers: { location: "https://other.invalid/" } });
  });
  await assert.rejects(uploadMedia(env, png), /Upload unconfirmed/);
  await assert.rejects(downloadImage(photo.image_item), /unavailable/);
  await assert.rejects(createMedia(env, "hello", true), /unavailable/);
  await assert.rejects(createMedia({ ...env, IMAGE_MODEL: "custom" }, "cat", false), /307/);
  assert.equal(calls.length, 5);
  assert.ok(calls.every(([url, redirect]) => redirect === "manual" && !url.includes("other.invalid")));
});

test("profile requests reuse the same illustrated portrait without inference", async t => {
  const log = harness(t);
  const requests = ["/avatar", "let's try again to send your profile picture to me",
    "Can you send me a picture of yourself?", "can you draw your profile picture by yourself now?",
    "发张你的头像", "给我发张你的头像"];
  for (const [n, text] of requests.entries()) {
    await log.turn(n + 1, text);
    assert.equal(log.uploads[n]?.toString("base64") === portrait, true, text);
  }
  assert.equal(log.models.length, 0);
});

test("explicit and spontaneous cards share a renderer and keep tags out of memory", async t => {
  const log = harness(t);
  await log.turn(1, "/card yay 98/100! You did it!");
  assert.ok(log.uploads[0].equals(renderCard("yay", "98/100! You did it!")));
  assert.equal(log.uploads[0].readUInt32BE(16), 640);
  assert.equal(log.uploads[0].readUInt32BE(20), 380);
  assert.equal(log.models.length, 0);
  log.response = 'So happy for you!\n[[CARD:yay|98/100! You did it!]]\n[[MEMORY]] {"kind":"interest","quote":"I like math"}';
  const state = await log.turn(2, "I like math and got 98/100!");
  assert.equal(state.notes[0].quote, "I like math");
  assert.ok(log.uploads[1].equals(log.uploads[0]));
  assert.doesNotMatch(JSON.stringify(state), /CARD|base64/);
  assert.equal(log.models.length, 1);
  await log.turn(3, "Thanks!");
  assert.equal(log.uploads.length, 2);
  await log.turn(4, "/card hug <script>alert(1)</script>");
  assert.equal(log.uploads.length, 2);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /64/);
});

test("Workers AI is the default, uses only the requested prompt and never regenerates on retry", async t => {
  const calls = [];
  const log = harness(t, { AI: { run: async (...args) => {
    calls.push(args);
    return { image: portrait };
  } } });
  log.seed("Keep my tea warm");
  log.failures = 1;
  await assert.rejects(log.turn(2, "/draw warm winter scene"), /send failed/);
  const state = await log.turn(2, "/draw warm winter scene");
  assert.deepEqual(calls, [[flux, { prompt: "warm winter scene", steps: 4 }]]);
  assert.equal(log.models.length, 0);
  assert.equal(log.uploads[0].toString("base64") === portrait, true);
  assert.equal(log.uploads.length, 1);
  assert.doesNotMatch(JSON.stringify(state), /winter scene/);
});

test("no second provider request on rate limits, separate endpoint cannot inherit chat key", async t => {
  const log = harness(t, { AI: { run: async () => { throw new Error("429 secret data"); } } });
  await log.turn(1, "/draw an owl");
  assert.match(log.sent[0].item_list[0].text_item.text, /quota/);
  assert.doesNotMatch(JSON.stringify(log.sent), /secret data/);
  await assert.rejects(createMedia({ ...env, IMAGE_MODEL:"other", IMAGE_API_BASE:"https://other.invalid/v1" }, "cat", false), /401/);
  assert.equal(log.models.length, 0);
});

test("plain English and Chinese picture requests send actual WeChat images without a model call", async t => {
  const log = harness(t);
  const examples = [
    "you can't send picture to me directly?", "Can you send me a picture?",
    "Alex, could you please send me a photo?", "Can’t you send pictures directly?",
    "你不能直接发图片给我吗？", "给我发一张图片", "来个表情包", "可以发张照片给我看看吗？"
  ];
  for (const [index, request] of examples.entries()) {
    await log.turn(index + 1, request);
    assert.equal(log.sent.at(-1).item_list[0].type, 2, request);
  }
  assert.equal(log.uploads.length, examples.length);
  assert.equal(log.models.length, 0);
});

test("user attachments, custom subjects, quoted instructions and opt-outs are not generic picture requests", () => {
  for (const message of [
    "can you try again?I have add picture send to you", "Can I send you a photo?",
    "Don't send me a picture", "Please do not send photos.", "Send me a picture of a lake",
    "Can you send me a picture of yourself?", "Translate 'Send me a picture'", "我给你发张图片",
    "不要给我发图", "发一张瑞士的照片", "/draw a picture", "/stickers off"
  ]) assert.equal(directPictureRequest(message), false, message);
});

test("private photo enters vision once without retaining bytes, caption can be a memory", async t => {
  const log = harness(t);
  await log.turn(1, [photo], { from_user_id: "outsider" });
  await log.turn(2, [photo], { group_id: "team" });
  assert.equal(log.downloads, 0);
  log.response = 'Aw! Would that cat like a hug?\n[[MEMORY]] {"kind":"interest","quote":"I own a cat"}';
  let state = await log.turn(3, [photo]);
  assert.equal(state.notes, undefined);
  assert.doesNotMatch(JSON.stringify(state), /base64|a\+b&c|aes_key|image_url/);
  assert.equal(log.models[0].body.model, "sight");
  assert.equal(log.models[0].body.messages.at(-1).content[1].image_url.url, "data:image/png;base64," + stickers.hug);
  await log.turn(3, [photo]);
  assert.equal(log.downloads, 1);
  state = await log.turn(4, [photo, words("I own a cat")]);
  assert.equal(state.notes[0].quote, "I own a cat");
  assert.equal(log.models[1].body.messages.at(-1).content[0].text, "I own a cat");
  await log.turn(5, "Isn't she sweet?");
  assert.equal(log.models[2].body.model, "chat");
  assert.doesNotMatch(JSON.stringify(log.models[2]), /image_url|base64/);
});

test("automatic stickers survive retry without repeating text, memory, model or upload", async t => {
  const log = harness(t);
  log.failures = 1;
  log.response = 'Big hug!\n[[STICKER:hug]]\n[[MEMORY]] {"kind":"interest","quote":"I like cats"}';
  await assert.rejects(log.turn(1, "I like cats"), /send failed/);
  const state = await log.turn(1, "I like cats");
  assert.equal(log.models.length, 1);
  assert.equal(log.uploads.length, 1);
  assert.deepEqual(log.uploads[0], png);
  assert.equal(log.tickets[0].media_type, 1);
  assert.deepEqual(log.sent.map(m => m.client_id), ["reply-1", "media-1", "media-1"]);
  assert.deepEqual(log.sent[0].item_list, [words("Big hug!")]);
  const item = log.sent[1].item_list[0];
  assert.equal(item.type, 2);
  assert.equal(item.image_item.mid_size, encrypted.length);
  assert.equal(atob(item.image_item.media.aes_key), log.tickets[0].aeskey);
  assert.equal(item.image_item.media.encrypt_query_param, "upload-id");
  assert.equal(state.history.length, 2);
  assert.equal(state.notes.length, 1);
  assert.doesNotMatch(JSON.stringify(state), /STICKER|aes_key|upload-id/);
  await log.turn(2, "Thanks");
  assert.equal(log.uploads.length, 1);
});

test("IPA stress, length and theta survive both English checks without hiding other scripts",async t=>{
  const log=harness(t);
  for(const [i,text] of ["theoretical /ˌθiːəˈrɛtɪkəl/","thought [θɔːt] — listen for θ.","think /θɪŋk/ [中文]","mixed /слово/"].entries()){
    log.response=text;
    await log.turn(i+1,"Please add IPA after each word.");
    const sent=log.sent.at(-1).item_list[0].text_item.text;
    if(i<2)assert.equal(sent,text);
    else assert.match(sent,/trouble putting that into English/);
  }
});

test("WeChat keeps the requested speech format in copyable examples and never bills for help",async t=>{
  const log=harness(t);
  let id=0;
  for (const command of ["bubble","mp3","say"]) {
    for (const suffix of [""," 你好"," "+"a".repeat(501)]) {
      await log.turn(++id,"/"+command+suffix);
      const text=log.sent.at(-1).item_list[0].text_item.text;
      assert.ok(text.endsWith("```text\n/"+command+" Good morning!\n```"));
      assert.match(text,suffix.length>500?/500 characters/:suffix?/in English/:/one message/);
      if (command==="bubble") {
        assert.match(text,/WeChat may hide/);
        assert.doesNotMatch(text,/\/say|\/mp3/);
      }
    }
  }
  assert.equal(log.models.length,0);
  assert.equal(log.tickets.length,0);
});

test("following the WeChat /bubble example requests SILK even in file mode",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const calls=[];
  const log=harness(t,{AI:{run:async(_,body)=>{
    calls.push(body.text);
    return new Response(Buffer.concat(Array(42).fill(frame))).body;
  }}});
  await log.turn(1,"/voice file");
  await log.turn(2,"/bubble");
  const example=log.sent.at(-1).item_list[0].text_item.text.split("\n").at(-2);
  const state=await log.turn(3,example);
  assert.deepEqual(calls,["Good morning!"]);
  assert.deepEqual(log.tickets.map(t=>t.media_type),[4]);
  assert.deepEqual(log.sent.map(m=>m.item_list[0].type),[1,1,3,1]);
  assert.equal(state.nativeVoice,undefined);
});

test("WeChat reserves native notes for /bubble even with an old native preference",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const log=harness(t,{AI:{run:async()=>new Response(Buffer.concat(Array(42).fill(frame))).body}});
  log.legacyNativeVoice();
  await log.turn(1,"/say Good morning!");
  await log.turn(2,"/voice native");
  assert.match(log.sent.at(-1).item_list[0].text_item.text,/\/say always sends an MP3[\s\S]*\/bubble Good morning!/);
  await log.turn(3,"Pronounce thorough");
  await log.turn(4,"/say Good morning!");
  await log.turn(5,"/bubble Good morning!");
  assert.deepEqual(log.tickets.map(t=>t.media_type),[3,3,3,4]);
  assert.deepEqual(log.sent.map(m=>m.item_list[0].type),[4,1,4,4,3,1]);
});

test("WeChat reports native note status without switching to a file, even on rejection",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const mp3=Buffer.concat(Array(42).fill(frame));
  let calls=0;
  const log=harness(t,{AI:{run:async()=>{calls++;return new Response(mp3).body}}});
  log.sentId="accepted-id";
  await log.turn(1,"/bubble Hey Casey, how was your day?");
  assert.equal(log.tickets[0].media_type,4);
  assert.equal(log.uploads[0].toString("ascii",0,10),"\x02#!SILK_V3");
  const item=log.sent[0].item_list[0];
  assert.deepEqual(log.sent.map(m=>m.item_list[0].type),[3,1]);
  assert.match(log.sent[1].item_list[0].text_item.text,/WeChat may hide/);
  assert.notEqual(log.sent[0].client_id,log.sent[1].client_id);
  assert.equal(item.type,3);
  assert.equal(item.voice_item.encode_type,6);
  assert.equal(item.voice_item.sample_rate,16000);
  assert.equal(item.voice_item.playtime,1020);
  await log.turn(2,"/say Hello");
  assert.equal(log.tickets.at(-1).media_type,3);
  await log.turn(3,"/voice native");
  await log.turn(4,"/voice off");
  log.rejectVoice=true;
  const state=await log.turn(5,"/bubble Hello");
  assert.equal(state.voiceOff,true);
  assert.equal(state.nativeVoice,undefined);
  assert.deepEqual(log.tickets.map(t=>t.media_type),[4,3,4]);
  assert.match(log.sent.at(-1).item_list[0].text_item.text,/WeChat rejected/);
  assert.equal(calls,3);
  await log.turn(6,"/mp3 Hello");
  assert.deepEqual(log.uploads.at(-1),mp3);
  assert.equal(log.sent.at(-1).item_list[0].file_item.file_name,"Alex.mp3");
});

test("retrying the WeChat status never resends a note or bills twice",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  let calls=0;
  const log=harness(t,{AI:{run:async()=>{calls++;return new Response(Buffer.concat(Array(42).fill(frame))).body}}});
  for(const rejected of [false,true]){
    const id=rejected?2:1;
    log.rejectVoice=rejected;
    log.failNotice=true;
    await assert.rejects(log.turn(id,"/bubble Hello"),/notice failed/);
    log.failNotice=false;
    const state=await log.turn(id,"/bubble Hello");
    assert.equal(state.pending,null);
    assert.equal(log.sent.at(-1).client_id,log.sent.at(-2).client_id);
    assert.match(log.sent.at(-1).item_list[0].text_item.text,rejected?/rejected/:/may hide/);
    assert.equal(calls,id);
    assert.equal(log.uploads.length,id);
  }
  assert.deepEqual(log.sent.map(m=>m.item_list[0].type),[3,1,1,3,1,1]);
});

test("WeChat never substitutes an MP3 for a malformed or overlong native note",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const log=harness(t,{AI:{run:async(_,body)=>new Response(body.text==="Long"?
    Buffer.concat(Array(2501).fill(frame)):"ID3bad").body}});
  await log.turn(1,"/bubble Hello");
  assert.match(log.sent.at(-1).item_list[0].text_item.text,/couldn't prepare/);
  await log.turn(2,"/bubble Long");
  assert.match(log.sent.at(-1).item_list[0].text_item.text,/over 60 seconds/);
  assert.equal(log.tickets.length,0);
});

test("WeChat retries an uncertain note under its original ID and only then sends the notice",async t=>{
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  let calls=0;
  const log=harness(t,{AI:{run:async()=>{calls++;return new Response(Buffer.concat(Array(42).fill(frame))).body}}});
  log.failures=1;
  await assert.rejects(log.turn(1,"/bubble Hello"),/send failed/);
  await log.turn(1,"/bubble Hello");
  await log.turn(1,"/bubble Hello");
  assert.equal(calls,1);
  assert.equal(log.uploads.length,1);
  assert.deepEqual(log.sent.map(m=>m.item_list[0].type),[3,3,1]);
  assert.deepEqual(log.sent[0],log.sent[1]);
});

test("Aura delivers a pronunciation demo and retries the upload reference without billing twice",async t=>{
  const calls=[];
  const log=harness(t,{AI:{run:async(model,body)=>{
    calls.push([model,body]);
    return new Response("ID3synthetic").body;
  }}});
  log.failures=1;
  await assert.rejects(log.turn(1,"Pronounce theoretical"),/send failed/);
  await log.turn(1,"Pronounce theoretical");
  assert.deepEqual(calls,[["@cf/deepgram/aura-2-en",{text:"theoretical",speaker:"orion",encoding:"mp3"}]]);
  assert.equal(log.sent.at(-1).item_list[0].file_item.file_name,"Alex.mp3");
  assert.equal(log.models.length,0);
  await log.turn(2,quoting("给我发一段语音",words("Think it through.")));
  assert.equal(calls[1][1].text,"Think it through.");
  await log.turn(3,[voice("Good evening.")]);
  await log.turn(4,"Send me a voice note.");
  assert.equal(calls[2][1].text,"Good evening.");
});

test("explicit drawings and MP3s use scoped input, retry and real file items", async t => {
  const log = harness(t);
  log.seed("private note");
  log.failures = 1;
  await assert.rejects(log.turn(2, "/draw a cat"), /send failed/);
  await log.turn(2, "/draw a cat");
  assert.equal(log.models.length, 1);
  assert.equal(log.models[0].body.prompt, "a cat");
  assert.doesNotMatch(JSON.stringify(log.models), /private note/);
  assert.equal(log.sent.at(-1).item_list[0].type, 2);
  await log.turn(3, "/say Good morning!");
  const audio = log.sent.at(-1).item_list[0];
  assert.equal(audio.type, 4);
  assert.equal(audio.file_item.file_name, "Alex.mp3");
  assert.equal(log.tickets[1].media_type, 3);
  assert.equal(log.uploads[1].toString(), "ID3mock-audio");
  assert.equal(log.models[1].body.input, "Good morning!");
  assert.equal(log.models.length, 2);
});

test("voice transcripts cannot execute commands, and untranscribed voice receives a notice", async t => {
  const log = harness(t);
  await log.turn(1, [voice()]);
  assert.match(log.sent[0].item_list[0].text_item.text, /transcript/);
  await log.turn(2, [voice("/draw a bike")]);
  assert.equal(log.models[0].path, "/v1/chat/completions");
  assert.equal(log.models[0].body.messages.at(-1).content, "/draw a bike");
  log.seed("coffee");
  const state = await log.turn(4, [photo, words("/forget all")]);
  assert.equal(state.notes.length, 1);
});

test("media switches and graceful failures preserve normal text chat", async t => {
  const log = harness(t);
  await log.turn(1, "/vision off");
  await log.turn(2, [photo]);
  assert.equal(log.downloads, 0);
  await log.turn(3, "/stickers off");
  log.response = "Nice!\n[[STICKER:yay]]";
  await log.turn(4, "Yay");
  assert.equal(log.uploads.length, 0);
  assert.equal(log.sent.at(-1).item_list[0].text_item.text, "Nice!");
  await log.turn(5, "/sticker night");
  assert.equal(log.uploads.length, 1);
  assert.equal(log.models.length, 1);
  await log.turn(6, "/vision on");
  log.failModel = true;
  await log.turn(7, [photo]);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /VISION_MODEL/);
  await log.turn(8, "/draw failed");
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /IMAGE_MODEL/);
  log.failModel = false;
  await log.turn(9, "Hi");
  assert.equal(log.sent.at(-1).item_list[0].text_item.text, "Nice!");
});

test("casual sticker request needs no model, and interrupted generation never bills twice", async t => {
  const log = harness(t);
  await log.turn(1, "来个表情包");
  assert.equal(log.sent[0].item_list[0].type, 2);
  assert.equal(log.models.length, 0);
  let checkpoint;
  const chat = new EnglishChat({ storage: {
    put: async (_, state) => { checkpoint = structuredClone(state); }
  } }, env);
  const state = { history: [], seen: [] };
  await chat.markMediaPending(state, "1");
  await chat.receive(checkpoint);
  assert.equal(log.models.length, 0);
  assert.match(log.sent.at(-1).item_list[0].text_item.text, /interrupted/);
});

test("CDN accepts both key encodings and hex overrides, rejects unsafe URLs, invalid and oversized data", async t => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async () => { count++; return new Response(encrypted); });
  const hex = key.toString("hex");
  const media = { full_url: "https://novac2c.cdn.weixin.qq.com/c2c/download", aes_key: btoa(hex) };
  assert.equal(await downloadImage({ media }), "data:image/png;base64," + stickers.hug);
  assert.equal(await downloadImage({ media: { ...media, aes_key: "bad" }, aeskey: hex }), "data:image/png;base64," + stickers.hug);
  await assert.rejects(downloadImage({ media: { full_url: "https://novac2c.cdn.weixin.qq.com.invalid/x" } }));
  await assert.rejects(uploadMedia(env, Buffer.from("not a png")));
  assert.equal(count, 2);
  globalThis.fetch = async () => new Response(new Uint8Array(4 * 1024 * 1024 + 17));
  await assert.rejects(downloadImage({ media }), /large/);
});
