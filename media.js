import {routeMedia} from "./services.js";
import { measure, httpError } from "./operations.js";
import { Buffer } from "node:buffer";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { trustedOrigin, wechat } from "./wechat.js";

// Protocol: Tencent/openclaw-weixin docs/protocol_zh_CN.md (CDN media).
const cdn = "https://novac2c.cdn.weixin.qq.com/c2c/";
const maxBytes = 4 * 1024 * 1024;

// Workers at our compatibility date reject redirect: "error" before sending.
// Return redirects to the caller so the existing HTTP checks reject them.
function mediaFetch(url, options) {
  return fetch(url, { ...options, redirect: "manual" });
}

function cdnUrl(full, action, param, filekey) {
  if (full) {
    const url = new URL(full);
    trustedOrigin(url.href);
    if (url.username || url.password || !url.hostname.endsWith(".cdn.weixin.qq.com")) throw new Error("Invalid CDN");
    return url.href;
  }
  if (!param) throw new Error("Missing media parameter");
  return cdn + action + "?encrypted_query_param=" + encodeURIComponent(param) +
    (filekey ? "&filekey=" + filekey : "");
}

export async function readLimited(res, limit) {
  if (!res.ok || !res.body || Number(res.headers.get("content-length")) > limit) {
    await res.body?.cancel();
    throw new Error("Media unavailable or too large");
  }
  const reader = res.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new Error("Media too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}

export function imageMime(bytes) {
  if (bytes.length > maxBytes || bytes.length < 12) throw new Error("Invalid image size");
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  throw new Error("Unsupported image");
}

function mediaKey(image) {
  if (!image.aeskey && !image.media.aes_key) return null;
  const decoded = image.aeskey ? Buffer.from(image.aeskey) : Buffer.from(image.media.aes_key, "base64");
  if (!image.aeskey && decoded.length === 16) return decoded;
  const hex = decoded.toString("utf8");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error("Invalid image key");
  return Buffer.from(hex, "hex");
}

export async function downloadWeChatBytes(image) {
  const media = image.media;
  const key = mediaKey(image);
  const url = cdnUrl(media.full_url, "download", media.encrypt_query_param);
  const res = await mediaFetch(url, { signal: AbortSignal.timeout(15000) });
  let bytes = await readLimited(res, maxBytes + 16);
  if (key) {
    const decipher = createDecipheriv("aes-128-ecb", key, null);
    bytes = Buffer.concat([decipher.update(bytes), decipher.final()]);
  }
  return bytes;
}

export async function downloadImage(image) {
  const bytes = await downloadWeChatBytes(image);
  return "data:" + imageMime(bytes) + ";base64," + bytes.toString("base64");
}

// Only a small reference enters pending state. Never persist the file itself.
export async function uploadMedia(env, bytes, audio = false, duration = 0) {
  if (!audio) imageMime(bytes);
  if (!bytes.length || bytes.length > maxBytes) throw new Error("Invalid media size");
  const key = randomBytes(16);
  const filekey = randomBytes(16).toString("hex");
  const cipher = createCipheriv("aes-128-ecb", key, null);
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const ticket = await wechat(env.WX_ORIGIN, "getuploadurl", {
    filekey, media_type: duration ? 4 : audio ? 3 : 1, to_user_id: env.OWNER, rawsize: bytes.length,
    rawfilemd5: createHash("md5").update(bytes).digest("hex"), filesize: encrypted.length,
    no_need_thumb: true, aeskey: key.toString("hex")
  }, env.WX_TOKEN);
  const url = cdnUrl(ticket.upload_full_url, "upload", ticket.upload_param, filekey);
  const res = await mediaFetch(url, {
    method: "POST", body: encrypted, headers: { "Content-Type": "application/octet-stream" },
    signal: AbortSignal.timeout(20000)
  });
  const param = res.headers.get("x-encrypted-param")?.trim();
  await res.body?.cancel();
  if (res.status !== 200 || !param) throw httpError(res.status,"Upload unconfirmed");
  const media = { encrypt_query_param: param, aes_key: btoa(key.toString("hex")), encrypt_type: 1 };
  if (duration) return { type: 3, is_completed: true, voice_item: {
    media, encode_type: 6, bits_per_sample: 16, sample_rate: 16000, playtime: duration
  } };
  if (audio) return { type: 4, file_item: { media, file_name: "Alex.mp3", len: String(bytes.length) } };
  return { type: 2, image_item: { media, mid_size: encrypted.length } };
}

export const flux = "@cf/black-forest-labs/flux-1-schnell";
export const imageModel = env => env.IMAGE_MODEL || flux;
export const aura = "@cf/deepgram/aura-2-en";
export const speechModel = env => env.TTS_MODEL || (env.AI?.run ? aura : "gpt-4o-mini-tts");

async function mp3Response(res) {
  if (!res.ok) {
    await res.body?.cancel();
    throw httpError(res.status,"Speech HTTP " + res.status + " unavailable");
  }
  const bytes = await readLimited(res, maxBytes);
  if (bytes.length < 4 || (bytes.toString("latin1", 0, 3) !== "ID3" &&
      !(bytes[0] === 255 && (bytes[1] & 224) === 224))) throw new Error("Expected MP3");
  return bytes;
}

export function speechError(error) {
  const message = String(error?.message ?? "");
  if (/429|quota|rate limit|neurons/i.test(message)) return "I've hit the speech service limit. Please try again later.";
  if (/Speech HTTP (400|404)|binding missing/.test(message)) return "The speech model or voice isn't available. Please check the speech settings.";
  if (/Speech HTTP (401|403)/.test(message)) return "I couldn't access the speech service. Please check its permissions.";
  if (/Expected MP3|Media unavailable|too large/.test(message)) return "I didn't get a playable MP3. Try a shorter phrase.";
  return "I couldn't make the recording this time. Please try again later.";
}

function decodeImage(data) {
  if (typeof data !== "string") throw new Error("Expected base64 image");
  if (data.length > 6 * 1024 * 1024) throw new Error("Invalid image size");
  const bytes = Buffer.from(data, "base64");
  imageMime(bytes);
  return bytes;
}

export function drawingError(error) {
  const message = String(error?.message ?? "");
  if (error?.name === "TimeoutError" || /timed out|timeout/i.test(message)) return "The drawing timed out. I didn't retry it automatically. Please try again later.";
  if (/binding missing/.test(message)) return "The Workers AI binding is missing. Check the AI setting in wrangler.jsonc.";
  if (/429|quota|rate limit|neurons/i.test(message)) return "The drawing service hit a quota or rate limit. Please try again later.";
  if (/permission|unauthorized|forbidden|401|403/i.test(message)) return "I couldn't access the drawing service. Please check the permissions and API key.";
  if (/Invalid image size|too large/.test(message)) return "I couldn't send that image. It must be a valid picture up to 4 MiB.";
  if (/base64|Unsupported image|Invalid image/.test(message)) return "The drawing service sent an image format I can't open.";
  const status = /^Image HTTP (\d{3})$/.exec(message)?.[1];
  return "I couldn't create the drawing" + (status ? " (HTTP " + status + ")" : "") + ". Please check IMAGE_MODEL and the API settings.";
}

export async function createMedia(env, input, audio) {
  return measure(env,audio?"tts":"draw",report=>generateMedia(routeMedia(env,audio?"speech":"image"),input,audio,report));
}

async function generateMedia(env,input,audio,report) {
  if (audio && speechModel(env) === aura) {
    if (!env.AI?.run) throw new Error("Speech binding missing");
    const stream = await env.AI.run(aura, {text:input, speaker:env.TTS_VOICE || "orion", encoding:"mp3"});
    return mp3Response(new Response(stream));
  }
  if (!audio && imageModel(env) === flux) {
    if (!env.AI?.run) throw new Error("AI binding missing");
    const result = await env.AI.run(flux, { prompt: input, steps: 4 });
    report(result);
    return decodeImage(result?.image);
  }
  const body = audio
    ? { model: speechModel(env), input, voice: env.TTS_VOICE || "alloy", response_format: "mp3" }
    : { model: imageModel(env), prompt: input, n: 1, size: "1024x1024", quality: "low" };
  const base = !audio && env.IMAGE_API_BASE ? env.IMAGE_API_BASE.replace(/\/+$/, "") : env.API_BASE;
  if (!audio && !base.startsWith("https://")) throw new Error("Invalid image endpoint");
  // Never forward the chat credential to another service.
  const key = audio ? env.API_KEY : env.IMAGE_API_KEY || (base === env.API_BASE ? env.API_KEY : null);
  if (!key) throw new Error("Image HTTP 401");
  const res = await mediaFetch(base + (audio ? "/audio/speech" : "/images/generations"), {
    method: "POST", signal: AbortSignal.timeout(audio ? 30000 : 90000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify(body)
  });
  if (audio) return mp3Response(res);
  if (!res.ok) {
    await res.body?.cancel();
    throw httpError(res.status,"Image HTTP " + res.status);
  }
  const response = JSON.parse((await readLimited(res, 6 * 1024 * 1024)).toString("utf8"));
  report(response);
  return decodeImage(response.data?.[0]?.b64_json);
}
