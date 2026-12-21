// Run after wrangler deploy --dry-run --outdir .wrangler/voice-bundle.
// Compare the actual Worker bundle's SILK decoder to the Node implementation.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { encode, decode, getDuration } from "silk-wasm";
const dir = resolve(".wrangler/voice-bundle");
const wasm = readdirSync(dir).filter(name => name.endsWith(".wasm"));
const script = readFileSync(resolve(dir,"worker.js"),"utf8");
const mf = new Miniflare(convertV4MiniflareOptions({cf:false, workers: [{
  name:"alex", compatibilityDate:"2026-06-01", compatibilityFlags:["nodejs_compat"],
  modulesRoot:dir,
  modules:[
    {type:"ESModule",path:resolve(dir,"test.js"),contents:
      'import { convert, voiceNote } from "./worker.js"; export default { async fetch(r){ const b=Buffer.from(await r.arrayBuffer()); if(r.url.endsWith("/out")) return new Response((await voiceNote(b)).bytes); return new Response(await convert(b)) } }'},
    {type:"ESModule",path:resolve(dir,"worker.js"),contents:script+"\nexport { audioUrl as convert, voiceNote };"},
    ...wasm.map(name=>({type:"CompiledWasm",path:resolve(dir,name)}))
  ]
}]}));
async function checkRecording(seconds) {
  const pcm = Buffer.alloc(32000 * seconds);
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(12500 * Math.sin(i * 0.14)), i * 2);
  const { data } = await encode(pcm, 16000);
  const original = await decode(data, 16000);
  const res = await mf.dispatchFetch("https://example.invalid/voice", { method: "POST", body: data });
  const url = await res.text();
  assert.equal(res.status, 200, url.slice(0, 300));
  assert.ok(url.startsWith("data:audio/wav;base64,"));
  const result = Buffer.from(url.split(",")[1], "base64");
  assert.equal(result.readUInt32LE(24), 16000);
  assert.equal(result.length, pcm.length + 44);
  assert.ok(result.subarray(44).equals(original.data));
  console.log("SILK to WAV verified in workerd", seconds, "seconds");
}
try {
  // 42 silent MPEG-2 Layer III frames at 24 kHz, 48 kbps = 1008 ms.
  const frame=Buffer.alloc(144);
  frame.writeUInt32BE(0xfff364c0);
  const res=await mf.dispatchFetch("https://example.invalid/out", {method:"POST",body:Buffer.concat(Array(42).fill(frame))});
  const encoded=Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,200,encoded.toString("utf8",0,300));
  assert.equal(encoded.toString("ascii",0,10),"\x02#!SILK_V3");
  assert.equal(getDuration(encoded),1020);
  assert.equal((await decode(encoded,16000)).data.length,1020*32);
  console.log("MP3 to Tencent SILK verified in workerd");
  for (const seconds of [1, 10, 60]) await checkRecording(seconds);
} finally { await mf.dispose(); }
