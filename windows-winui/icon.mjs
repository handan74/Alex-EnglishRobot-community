import fs from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import sharp from "sharp";

const folder=process.argv[2],app=process.argv[3];
const {portrait}=await import(pathToFileURL(join(app,"assets","card-art.js")));
const sizes=[16,24,32,48,64,128,256];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
const chunks=[header];
let offset=header.length;
for(const [index,n] of sizes.entries()){
  const p=6+index*16;
  const mask=Buffer.from('<svg width="'+n+'" height="'+n+'"><circle cx="50%" cy="50%" r="49%" fill="white"/></svg>');
  const chunk=await sharp(Buffer.from(portrait,"base64")).resize(n,n).ensureAlpha().composite([{input:mask,blend:"dest-in"}]).png().toBuffer();
  header[p]=header[p+1]=n%256;header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);
  header.writeUInt32LE(chunk.length,p+8);header.writeUInt32LE(offset,p+12);
  chunks.push(chunk);offset+=chunk.length;
}
fs.writeFileSync(join(folder,"alex.ico"),Buffer.concat(chunks));
