// silk-wasm 3.7.1 uses embind's dynamic Function constructors and filesystem
// loading in Node. Workers require precompiled Wasm and static JS bindings.
// Generate only the Worker adapter. Never edit files in node_modules.
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const lib = dirname(fileURLToPath(import.meta.resolve("silk-wasm")));
const out = ".wrangler/silk";
const license = await readFile(join(lib, "../LICENSE"), "utf8");
let src = await readFile(join(lib, "index.mjs"), "utf8");
function replace(start, end, replacement) {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw new Error("Unexpected silk-wasm wrapper. Verify the pinned version.");
  src = src.slice(0, i) + replacement + src.slice(j);
}
replace(",ca=typeof window", "var A=console.error", ";var u=(a,b)=>{throw b};");
replace("var ra;async function sa", "class va{", "");
replace("if(g.instantiateWasm)", "}(),$a=Z.z", "return a(new WebAssembly.Instance(compiled,b))");
// silk_decode and silk_encode use the same (buffer, sampleRate, callback) binding.
replace("k=new Function(...yb,zb)", ",p=Object.defineProperty(k,", `k=((name,fail,invoke,fn,cleanup,ret,cls,buf,rate,cb,free)=>(data,hz,output)=>{
  const ptr=buf.toWireType(null,data);
  try { return ret.fromWireType(invoke(fn,ptr,rate.toWireType(null,hz),cb.toWireType(null,output))); }
  finally { free(ptr); }
})(...z)`);
replace("a=new Function(...h,e+", ",d=\u0060methodCaller", `a=((ret,arg,convert)=>(obj,fn,refs,args)=>{
  const rv=fn.call(obj,arg.readValueFromPointer(args));
  return convert(ret,refs,rv);
})(...l)`);
if (src.includes("new Function") || !src.includes("function decode(")) throw new Error("Invalid decoder");
await mkdir(out, {recursive:true});
await copyFile(join(lib, "silk.wasm"), join(out, "silk.wasm"));
await writeFile(join(out, "decoder.js"), "/*!\n"+license+"*/\nimport compiled from './silk.wasm';\n"+src);
