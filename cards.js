import { Buffer } from "node:buffer";
import { deflateSync, inflateSync } from "node:zlib";
import { alphabet, templates } from "./assets/card-art.js";

const width = 640, height = 380;
let glyphs;
const unpack = value => inflateSync(Buffer.from(value, "base64"));

export function cardCaption(input) {
  const text = input.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  if (!/^[\x20-\x7e]{1,64}$/.test(text) || /[<>{}\[\]@]|https?:|(?:\d[\s-]*){7}/i.test(text)) return;
  return text;
}

function measure(text) {
  return [...text].reduce((sum, ch) => sum + (ch === " " ? 14 : glyphs[ch][0] + 3), 0);
}

function layout(text) {
  for (let font = 48; font >= 16; font -= 2) {
    const scale = font / 48;
    const lines = [""];
    for (const word of text.split(" ")) {
      const line = (lines.at(-1) + " " + word).trim();
      if (measure(line) * scale <= 322) lines[lines.length - 1] = line;
      else lines.push(word);
    }
    if (lines.length * 60 * scale <= 190 && lines.every(s => s && measure(s) * scale <= 322)) return { scale, lines };
  }
  throw new Error("Caption too wide");
}

// PNG chunks contain a big-endian length and CRC32 over the chunk type and bytes.
const table = Uint32Array.from({length:256}, (_, n) => {
  for (let i=0; i<8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});
function chunk(name, bytes = Buffer.alloc(0)) {
  const data = Buffer.alloc(bytes.length + 12);
  data.writeUInt32BE(bytes.length);
  data.write(name, 4);
  bytes.copy(data, 8);
  let crc = -1;
  for (let i=4; i<data.length-4; i++) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8);
  data.writeUInt32BE((crc ^ -1) >>> 0, data.length - 4);
  return data;
}

function png(rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = width * 3;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y=0; y<height; y++) rgb.copy(rows, y*(stride+1)+1, y*stride, (y+1)*stride);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"), chunk("IHDR",header),
    chunk("IDAT",deflateSync(rows,{level:1})), chunk("IEND")]);
}

// Only render fixed templates and glyph masks. Neither user nor model supplies code.
export function renderCard(theme, input) {
  const text = cardCaption(input);
  if (!text || !Object.hasOwn(templates, theme)) throw new Error("Invalid card");
  glyphs ??= JSON.parse(unpack(alphabet).toString());
  const { scale, lines } = layout(text);
  const { raw, ink } = templates[theme];
  const rgb = unpack(raw);
  let top = 176 - lines.length * 30 * scale;
  for (const line of lines) {
    let left = 36;
    for (const ch of line) {
      if (ch === " ") { left += 14 * scale; continue; }
      const [w, data] = glyphs[ch];
      const mask = Buffer.from(data, "base64");
      for (let y=0; y<64*scale; y++) {
        for (let x=0; x<w*scale; x++) {
          const a = mask[Math.floor(y/scale)*w + Math.floor(x/scale)] / 255;
          if (!a) continue;
          const offset = ((Math.round(top)+y)*width + Math.round(left)+x)*3;
          for (let i=0; i<3; i++) rgb[offset+i] = Math.round(rgb[offset+i]*(1-a) + ink[i]*a);
        }
      }
      left += (w+3)*scale;
    }
    top += 60*scale;
  }
  return png(rgb);
}
