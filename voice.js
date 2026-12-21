import { Buffer } from "node:buffer";
import { decode } from "silk-wasm";
import { downloadWeChatBytes } from "./media.js";

const limit = 4 * 1024 * 1024;

export function wav(pcm) {
  if (!pcm.length || pcm.length > limit || pcm.length % 2) throw new Error("Invalid PCM");
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// Bound decoded work before entering the codec. Tencent SILK may have a
// leading 0x02 and standard SILK may end with a 0xffff terminator.
async function silk(bytes, start) {
  let i = start + 9, frames = 0;
  while (i < bytes.length) {
    const size = bytes.readUInt16LE(i);
    i += 2;
    if (size === 65535 && i === bytes.length) break;
    if (!size || size > 1024 || i + size > bytes.length || ++frames > 3200) throw new Error("Invalid SILK");
    i += size;
  }
  if (!frames) throw new Error("Empty SILK");
  return wav((await decode(bytes, 16000)).data);
}

export async function audioUrl(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12 || bytes.length > limit) throw new Error("Invalid voice size");
  const magic = bytes.toString("latin1", 0, 12);
  const start = bytes[0] === 2 ? 1 : 0;
  let type;
  if (magic.startsWith("#!SILK_V3", start)) {
    bytes = await silk(bytes, start);
    type = "wav";
  } else if (magic.startsWith("RIFF") && magic.endsWith("WAVE") && bytes.length > 44) type = "wav";
  else if (magic.startsWith("OggS")) type = "ogg";
  else if (magic.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2)) type = "mpeg";
  else if (magic.slice(4,8) === "ftyp" && /^(M4A |mp42|isom)/.test(magic.slice(8))) type = "mp4";
  else throw new Error("Unsupported voice format");
  return "data:audio/" + type + ";base64," + bytes.toString("base64");
}

export async function recording(input, download = downloadWeChatBytes) {
  for (const ref of new Set(input.recording || [])) {
    try {
      return await audioUrl(await download(ref));
    } catch { /* Try the original QQ URL if the WAV preview expired. */ }
  }
}
