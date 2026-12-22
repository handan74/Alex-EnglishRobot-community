import { protect } from "./privacy.js";
import { Buffer } from "node:buffer";
import { readLimited, imageMime } from "./media.js";
import { missingPhoto } from "./quotes.js";

const api = "https://api.bot.qq.com";
const imageLimit = 4 * 1024 * 1024;

export class QQApi {
  constructor({ appId, appSecret }) {
    this.appId = appId;
    this.appSecret = appSecret;
  }

  async token() {
    if (this.expires > Date.now()) return this.access;
    if (!this.refreshing) this.refreshing = this.refresh().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async refresh() {
    const res = await fetch(api + "/app/getAppAccessToken", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appId: this.appId, clientSecret: this.appSecret })
    });
    const data = res.ok && await res.json();
    if (!data.access_token || Number(data.code)) throw Object.assign(new Error("QQ authorization failed"),{status:res.ok?401:res.status});
    this.expires = Date.now() + Math.max(0, Number(data.expires_in) - 300) * 1000;
    return this.access = data.access_token;
  }

  async request(path, body, retry = true) {
    const token = await this.token();
    const res = await fetch(api + path, {
      method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { Authorization: "QQBot " + token, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 401 && retry) {
      await res.body?.cancel();
      if (this.access === token) this.expires = 0;
      return this.request(path, body, false);
    }
    const data = res.ok && await res.json();
    if (!data || Number(data.code)) throw Object.assign(new Error("QQ request failed"), {
      status: res.status, rejected: res.status === 400 || res.status === 415 || !!Number(data?.code)
    });
    return data;
  }

  async upload(owner, bytes, audio, duration = 0) {
    if (!bytes.length || bytes.length > imageLimit) throw new Error("Invalid media size");
    const name = audio ? "Alex.mp3" : "Alex." + imageMime(bytes).split("/")[1];
    const data = await this.request("/v2/users/" + encodeURIComponent(owner) + "/files", {
      file_type: duration ? 3 : audio ? 4 : 1, file_data: Buffer.from(bytes).toString("base64"),
      file_name: duration ? undefined : name, srv_send_msg: false
    });
    if (!data.file_info) throw new Error("QQ upload failed");
    return { file_info: data.file_info };
  }

  async send(owner, msgId, item, seq) {
    const body = typeof item === "string" ? { msg_type: 0, content: item }
      : item.markdown ? { msg_type: 2, markdown: item.markdown }
      : { msg_type: 7, media: item };
    if (msgId) Object.assign(body, { msg_id: msgId, msg_seq: seq });
    const result = await this.request("/v2/users/" + encodeURIComponent(owner) + "/messages", body);
    if (!result.id) throw new Error("Unconfirmed QQ delivery");
    return result.ext_info?.ref_idx || result.id;
  }
}

export async function downloadQQBytes(image) {
  const url = new URL(image.url?.startsWith("//") ? "https:" + image.url : image.url);
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      !/(^|\.)(qpic\.cn|qlogo\.cn|multimedia\.nt\.qq\.com(?:\.cn)?|qqbot\.ugcimg\.cn|gchat\.qpic\.cn|gtimg\.cn|qqbot\.qq\.com)$/i.test(url.hostname)) {
    throw new Error("Unknown QQ media origin");
  }
  const res = await fetch(url.href, { redirect: "manual", signal: AbortSignal.timeout(15000) });
  return readLimited(res, imageLimit);
}

export async function downloadQQImage(image) {
  const bytes = await downloadQQBytes(image);
  return "data:" + imageMime(bytes) + ";base64," + bytes.toString("base64");
}

const clean = v => typeof v === "string" ? v.trim() : "";
const image = a => /^image\/(jpeg|png|webp)$/i.test(a?.content_type) && clean(a.url);
const voice = a => /^(voice|audio\/.+)$/i.test(a?.content_type) || !!(a?.voice_wav_url || a?.wav_url);
function index(msg, name) {
  const ext = msg.message_scene?.ext;
  return Array.isArray(ext) && ext.find(v => typeof v === "string" && v.startsWith(name + "="))?.slice(name.length + 1) || "";
}

function quoted(msg, history, ref) {
  const elements = Array.isArray(msg.msg_elements) ? msg.msg_elements : [];
  const part = ref ? elements.find(e => e?.msg_idx === ref) : elements.length === 1 && elements[0];
  const prior = ref && history.find(h => h.id === ref || h.itemId === ref);
  const file = part?.attachments?.[0];
  if (image(file)) return { image: { url: file.url }, context: { photo: true } };
  if (prior?.type === 2 || file?.content_type?.startsWith("image/")) return { error: missingPhoto };
  const text = clean(voice(file) ? file.asr_refer_text : part?.content) || prior?.content;
  if (!text) return { error: "I couldn't see the message you quoted. Could you paste it here?" };
  return { context: { text: text.slice(0, 1100), author: prior?.role, transcript: voice(file) || prior?.type === 3 || undefined } };
}

// Persist only the fields used for this turn, never the raw event or auth_token.
export function qqTurn(msg, history) {
  const itemId = index(msg, "msg_idx");
  const ref = index(msg, "ref_msg_idx");
  const input = { platform: "QQ", quoteKey: "qqQuote", text: clean(msg.content).slice(0, 800) };
  const files = msg.attachments || [];
  if (![0, 103].includes(msg.message_type ?? 0) || msg.ark_data || !Array.isArray(files)) {
    input.error = "I can't read that format yet. Could you send plain text or a photo?";
  } else if (files.length > 1) {
    input.error = "Please send one attachment at a time.";
  } else if (files.length) {
    const file = files[0];
    if ((file?.content_type==="application/pdf" || /\.pdf$/i.test(file?.filename||file?.file_name||"")) && clean(file?.url)) {
      input.pdf={url:file.url,file_name:clean(file.filename||file.file_name)};
    } else if (image(file)) {
      input.image = { url: file.url };
      input.history = "[Photo] " + input.text;
    } else if (voice(file)) {
      input.voice = true;
      input.text = clean(file.asr_refer_text).slice(0, 800);
      input.recording = [file.voice_wav_url, file.wav_url, file.url].map(clean).filter(Boolean);
    } else input.error = "I can't open this attachment. Try a JPG, PNG or WebP photo.";
  }
  if (msg.message_type === 103 || ref || msg.msg_elements?.length) input.quote = quoted(msg, history, ref);
  if (!input.error && !input.image && !input.voice && !input.pdf && !input.text) input.error = "Could you add a question or a little more detail?";
  protect(input,input.voice ? files[0].asr_refer_text : msg.content, [msg.content,
    ...(Array.isArray(msg.msg_elements)?msg.msg_elements.flatMap(p=>[p?.content,p?.attachments?.[0]?.asr_refer_text]):[])],
    !input.quote && !files.length && !msg.msg_elements?.length && (msg.message_type??0)===0);
  const source = { id: msg.id, itemId, type: input.image ? 2 : input.voice ? 3 : 1 };
  return { input, source, id: JSON.stringify([msg.id, itemId || msg.msg_seq || 0]) };
}
