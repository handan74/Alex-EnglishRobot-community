import { firstRun } from "./defaults.js";
import { pulse, measure } from "./operations.js";
import { canGroup, collectDelay, combine, localHistory } from "./dialogue.js";
import { QQApi, downloadQQBytes, downloadQQImage, qqTurn } from "./qq-api.js";
import { expirePlans } from "./memory.js";

const minute = 60000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const validOwner = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const standalone = msg => !msg.attachments?.length && !msg.msg_elements?.length &&
  !msg.ark_data && !msg.message_type && !msg.message_scene?.ext?.some?.(v => String(v).startsWith("ref_msg_idx="));

export function qqConfig(raw) {
  let c;
  try { c = JSON.parse(raw); } catch { return; }
  if (!c || !/^\d{4,24}$/.test(c.appId) || typeof c.appSecret !== "string" || !c.appSecret ||
      !(validOwner(c.owner) || (/^[a-f0-9]{24}$/.test(c.pairCode) && Number.isSafeInteger(c.expires)))) return;
  return c;
}

// One existing Durable Object, separate keys. The QQ path has no WeChat or
// PushPlus credentials, and cannot reset the WeChat binding.
export class QQChannel {
  constructor(ctx, env, Conversation) {
    this.ctx = ctx;
    this.config = qqConfig(env.QQ_CONFIG);
    if (!this.config) return;
    const { appId } = this.config;
    this.api = new QQApi(this.config);
    this.key = "qq:" + appId;
    const storage = {
      put: (_, state) => ctx.storage.put(this.key, state),
      get: () => ctx.storage.get(this.key)
    };
    const { API_BASE, API_KEY, MODEL, AUDIO_MODEL, VISION_MODEL, IMAGE_MODEL, IMAGE_API_BASE, IMAGE_API_KEY, TTS_MODEL, TTS_VOICE, AI } = env;
    this.chat = new Conversation(storage, {
      features:env.features,services:env.services,ALEX_HAS_WX:env.ALEX_HAS_WX, planRequest:env.planRequest, API_BASE, API_KEY, MODEL, AUDIO_MODEL, VISION_MODEL, IMAGE_MODEL, IMAGE_API_BASE, IMAGE_API_KEY, TTS_MODEL, TTS_VOICE, AI,
      ALEX_HOST:env.ALEX_HOST, ALEX_EDITION:env.ALEX_EDITION, ALEX_INITIAL_AUDIO:env.ALEX_INITIAL_AUDIO, ALEX_INITIAL_VISION:env.ALEX_INITIAL_VISION, ALEX_NAME:env.ALEX_NAME, ALEX_STYLE:env.ALEX_STYLE, ALEX_LEVEL:env.ALEX_LEVEL,
      ALEX_SPEAKING:env.ALEX_SPEAKING, ALEX_CHAT_MODE:env.ALEX_CHAT_MODE
    });
    this.chat.platform = "QQ";
    this.chat.download = downloadQQImage;
    this.chat.downloadPDF = downloadQQBytes;
    this.chat.downloadVoice = url => downloadQQBytes({ url });
    this.chat.upload = (_, bytes, audio, duration) => this.api.upload(this.owner, bytes, audio, duration);
    this.chat.send = (state, text, key, seq = 1) => {
      const proactive = /^(?:morning|daily|companion|task)-/.test(key);
      return measure(this.chat.env,"send",()=>this.api.send(state.owner, proactive ? undefined : state.delivery?.msgId, text, key.startsWith("notice-") ? 3 : seq));
    };
    this.chat.sendItem = (state, media, key, seq) => measure(this.chat.env,"media",()=>this.api.send(state.owner, state.delivery.msgId, media, seq));
    this.serial = Promise.resolve();
    this.retryAt = 0;
    this.failures = 0;
  }

  enqueue(fn) {
    const next = this.serial.then(fn);
    this.serial = next.catch(() => console.warn("QQ event processing failed"));
    this.ctx.waitUntil(this.serial);
    return next;
  }

  async renew(){
    if(!this.config.single||!this.config.pairCode||this.config.owner||(await this.chat.storage.get())?.owner)return "QQ is already bound or unavailable. No binding changed.";
    const pairCode=crypto.randomUUID().replaceAll("-","").slice(0,24);
    await this.ctx.storage.put(this.key+":renew",{binding:this.config.pairCode,pairCode,expires:Date.now()+30*minute});
    return "Only in your own QQ private chat, within 30 minutes. Never share this code.\n\n```text\n/pair "+pairCode+"\n```";
  }

  async load() {
    const state = await this.chat.storage.get();
    const owner = this.config.owner || (state?.pairId === this.config.pairCode && state?.owner);
    if (owner && state?.owner === owner) return state;
    return { owner, history: [], seen: [], paused: true, ...firstRun(this.chat.env), ...(this.chat.env.ALEX_EDITION==='community'?{newChannel:true}:{}) };
  }

  // Collect short bursts before entering the shared turn queue. Commands and
  // attachments always start a new turn, and no other sender can join one.
  incoming(msg) {
    const sender = msg?.author?.user_openid;
    if (!validOwner(sender) || msg.author.bot || msg.group_openid || !msg.id ||
        (this.config.owner && sender !== this.config.owner)) return;
    const parsed=qqTurn(msg,[]);
    this.chat.journal?.onPeerMessage?.("QQ",parsed.id,sender);
    const groupable = standalone(msg) && canGroup(parsed.input);
    if (this.activeSender===sender && this.activeSeen?.includes(parsed.id)) return;
    const batch = this.batch;
    if (batch?.sender === sender && batch.messages.some(m => m.id === msg.id)) return;
    if (this.activeSender === sender && this.activeIds.has(msg.id)) return;
    if (batch && batch.sender === sender && groupable && batch.messages.length < 4 && Date.now() < batch.until) {
      batch.messages.push(msg);
      batch.extend(msg.content);
      return;
    }
    batch?.finish();
    if(this.latest?.sender===sender)this.latest.superseded=true;
    if (this.activeSender === sender && !this.activeIds.has(msg.id)) this.interrupt = true;
    const next = this.latest = { sender, messages: [msg], start: Date.now() };
    this.batch = groupable ? next : undefined;
    const ready = groupable ? new Promise(resolve=>{
      let timer;
      next.finish=()=>{
        clearTimeout(timer);
        if(next===this.batch)this.batch=undefined;
        resolve();
      };
      next.extend=text=>{
        clearTimeout(timer);
        const wait=Math.min(collectDelay(text||"",this.chat.env.ALEX_NAME),next.start+2400-Date.now());
        next.until=Date.now()+wait;
        if(next.messages.length===4 || wait<=0)next.finish();
        else timer=setTimeout(next.finish,wait);
      };
      next.extend(msg.content);
    }) : Promise.resolve();
    this.enqueue(async () => {
      await ready;
      if (next === this.batch) this.batch = undefined;
      this.activeSender = sender;
      this.activeIds = new Set(next.messages.map(m => m.id));
      this.interrupt = !!next.superseded;
      this.chat.interrupted = () => this.interrupt;
      try { await this.handle(msg, next.messages); }
      finally {
        if(this.latest===next)this.latest=undefined;
        this.activeSender = undefined; this.activeIds=undefined; this.activeSeen=undefined; this.chat.interrupted = undefined;
      }
    });
  }

  handle(msg, messages = [msg]) {
    return this.chat.run(() => this.process(msg, messages));
  }

  async process(msg, messages) {
    const sender = msg?.author?.user_openid;
    if (!validOwner(sender) || msg.author.bot || !msg.id || typeof msg.id !== "string" || msg.group_openid) return;
    const state = await this.load();
    if (!state.owner) {
      const renewed=this.config.single && await this.ctx.storage.get(this.key+":renew");
      const {pairCode,expires}=renewed?.binding===this.config.pairCode&&renewed?renewed:this.config;
      if (!pairCode || Date.now() >= expires || !standalone(msg) || msg.content?.trim() !== "/pair " + pairCode) return;
      state.owner = sender;
      state.pairId = this.config.pairCode;
      state.pairedAt = Date.now();
      await this.chat.storage.put("state", state);
    }
    if (sender !== state.owner) return;
    if (/^\/pair(?:\s|$)/i.test(msg.content?.trim() || "")) {
      if (state.pairMessage !== msg.id && standalone(msg)) {
        state.pairMessage = msg.id;
        await this.chat.storage.put("state", state);
        await this.api.send(sender, msg.id, "We're connected on QQ! Send /status to check the connection or /help for a quick guide.", 1);
      }
      return;
    }
    if(this.activeSender===sender)this.activeSeen=state.seen;
    const profile = await this.chat.prepareProfile(state);
    const previous=this.chat.interrupted;
    if(state.pending && messages.some(m=>{
      const id=qqTurn(m,[]).id;
      return !state.seen.includes(id) && !(state.pending.ids||[state.pending.id]).includes(id);
    }))this.chat.interrupted=()=>true;
    try { await this.recover(state); }
    finally { this.chat.interrupted=previous; }
    const turns = messages.filter(m => m.author.user_openid === sender && !m.group_openid && !m.author.bot)
      .map(m => qqTurn(m, localHistory(state))).filter(t => !state.seen.includes(t.id));
    if (!turns.length) return;
    const turn = combine(turns);
    expirePlans(state, new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10));
    // The reply sequence belongs to the last text in a burst.
    state.delivery = { msgId: turns.at(-1).source.id, source: turn.source, at: Date.now() };
    await this.deliver(state, turn, profile);
  }

  async recover(state) {
    if (!state.pending || !state.delivery) return;
    if (Date.now() - state.delivery.at >= 59 * minute) {
      state.seen = state.seen.concat(state.pending.ids || [state.pending.id]).slice(-200);
      delete state.pending;
      delete state.delivery;
      delete state.deletion;
      await this.chat.save(state);
      return;
    }
    // Do not synthesize a conversation or memory from missing input.
    if (!state.pending.incoming) state.pending.reply.remember = false;
    await this.deliver(state, { id: state.pending.id, source: state.delivery.source, input: {} });
  }

  async deliver(state, turn, profile) {
    this.owner = state.owner;
    for (let attempt = 0; ; attempt++) {
      try {
        await this.chat.processMessage(state, turn.input, turn.id, turn.source, profile);
        return;
      } catch (error) {
        if (attempt >= 2 || !state.pending || state.pending.attempts < 1) throw error;
        await pause(500 * (attempt + 1));
      }
    }
  }

  shutdown() {
    this.stopped=true;
    clearTimeout(this.reconnect);
    this.disconnect?.();
    return this.serial;
  }

  tick() {
    if(this.stopped)return;
    if (!this.chat) return;
    if (!this.socket && !this.connecting && Date.now() >= this.retryAt) {
      this.connecting = true;
      this.ctx.waitUntil(this.connect().catch(error => this.backoff(undefined,error)).finally(() => { this.connecting = false; }));
    }
    this.enqueue(() => this.chat.run(async () => {
      const state = await this.load();
      if (!state.owner) return;
      if (state.pending || (state.active && !state.paused)) await this.chat.prepareProfile(state);
      await this.recover(state);
      if (!state.active || state.paused) return;
      expirePlans(state, new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10));
      await this.chat.remind(state, Date.now());
    }));
  }

  backoff(code,error) {
    if(this.stopped)return;
    this.ready=false;
    pulse(this.chat.env,"gateway",error||{code});
    this.failures = Math.min(this.failures + 1, 6);
    const delay = [4914, 4915, 4014].includes(code) ? 30 * minute :
      code === 4008 ? minute : Math.min(minute, 1000 * 2 ** this.failures);
    this.retryAt = Date.now() + delay;
    clearTimeout(this.reconnect);
    this.reconnect = setTimeout(() => this.tick(), delay);
    console.warn("QQ connection unavailable", Number.isInteger(code)?code:"network");
  }

  async connect() {
    const { url } = await this.api.request("/gateway");
    const endpoint = new URL(url);
    if (endpoint.protocol !== "wss:" || endpoint.port || endpoint.username || endpoint.password ||
        !["api.bot.qq.com", "api.sgroup.qq.com"].includes(endpoint.hostname)) throw new Error("Invalid QQ gateway");
    const token = "QQBot " + await this.api.token();
    if(this.stopped)return;
    const socket = this.socket = new WebSocket(endpoint.href);
    let ack = true, heartbeat, started = false;
    const stop = code => {
      if (this.socket !== socket) return;
      this.socket = null;
      clearTimeout(handshake);
      clearInterval(heartbeat);
      if (code === 4004) this.api.expires = 0;
      if ([4004, 4006, 4007, 4009].includes(code) || code >= 4900) this.session = null;
      try { socket.close(1000, "Reconnect"); } catch {}
      this.backoff(code);
    };
    this.disconnect=stop;
    const handshake = setTimeout(() => stop(), 30000);
    const send = packet => socket.send(JSON.stringify(packet));
    socket.addEventListener("error", () => stop());
    socket.addEventListener("close", e => stop(e.code));
    socket.addEventListener("message", event => {
      if (this.socket !== socket) return;
      try {
        const { op, s, t, d } = JSON.parse(event.data);
        if (op === 10 && !started) {
          started = true;
          if (this.session) send({ op: 6, d: { token, session_id: this.session.id, seq: this.session.seq } });
          else send({ op: 2, d: { token, intents: 1 << 25, shard: [0, 1], properties: {} } });
          heartbeat = setInterval(() => {
            if (!ack) return stop();
            ack = false;
            try { send({ op: 1, d: this.session?.seq ?? null }); } catch { stop(); }
          }, Math.max(1000, Number(d.heartbeat_interval) || 45000));
        } else if (op === 11) {
          ack=true;
          if(this.ready)pulse(this.chat.env,"gateway");
        } else if (op === 7 || op === 9) {
          if (op === 9) this.session = null;
          stop();
        } else if (op === 0) {
          if (t === "READY" || t === "RESUMED") {
            clearTimeout(handshake);
            this.ready=true;
            pulse(this.chat.env,"gateway");
            this.failures = 0;
            if (t === "READY") this.session = { id: d.session_id };
            console.log("QQ gateway ready");
          }
          if (this.session && Number.isInteger(s)) this.session.seq = s;
          if (t === "C2C_MESSAGE_CREATE" && this.session) this.incoming(d);
        }
      } catch { stop(); }
    });
  }
}
