import fs from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import sharp from "sharp";

const folder=process.argv[2],app=join(folder,"app");
function adapt(name,replacements){
  const path=join(app,name);
  let text=fs.readFileSync(path,"utf8");
  for(const [a,b] of replacements){
    if(!text.includes(a))throw Error("Desktop integration needs review: "+name+" "+a);
    text=text.replaceAll(a,b);
  }
  fs.writeFileSync(path,text);
}
adapt("preview.html",[
  ["</style></head>",fs.readFileSync(new URL("layout.css",import.meta.url),"utf8")+"\n</style></head>"],
  ['<div id="trialPlan">','<div class="trialFields"><div id="trialPlan">'],
  ['<div class="message" id="error"','</div><div class="message" id="error"'],
  ['<label for="nick"','<div class="partnerFields"><label for="nick"'],
  ['<div class="actions"><button id="save"','</div><div class="actions"><button id="save"'],
  ["填写兼容 Chat Completions 的 HTTPS 地址，包含版本路径。","HTTPS 地址需含版本路径，支持 Chat Completions。"],
  ["安装 Node.js 24，解压同版本的源码包。在含有 package.json 的目录运行这两行。</small>",
    '将源码包上传到服务器并解压。在服务器上安装 Node.js 24，然后在含有 package.json 的目录运行下面两行。</small><button type="button" class="quiet" id="exportSource">保存服务器源码包</button>'],
  ["在启动 Alex 的窗口里按系统提示操作","在弹出的 OpenSSH 窗口里按系统提示操作"],
  ["请查看启动 Alex 的窗口","请查看 OpenSSH 窗口，登录成功后保持窗口运行"],
  ["关闭启动窗口后清除","退出 Alex 后清除"]
]);
adapt("panel.js",[
  ["再查看启动窗口里的登录提示","再查看 OpenSSH 窗口里的登录提示"],
  ["请在启动终端按回车，用新地址打开。","请右键单击托盘里的 Alex 图标，选择「返回本机向导」。"],
  ["请将原版源码包解压到新目录后重试。","请退出并重新运行原版 Alex 程序。"],
  ["请用包含 npm 的 Node.js 24 安装程序修复后重新打开向导。","请退出并重新运行原版 Alex 程序。"]
]);
fs.appendFileSync(join(app,"panel.js"),'\n$("exportSource").onclick=()=>window.chrome.webview.postMessage("save-server");\n');
adapt("client.js",[["已保存到 .alex-local/settings.json，未写入密钥。","已保存到本机，未写入密钥。"]]);
fs.copyFileSync(new URL("host.mjs",import.meta.url),join(app,"host.mjs"));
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
