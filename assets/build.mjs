// Original geometric cat and 5x7 lettering. No external fonts or photos.
import sharp from "sharp";
import {deflateSync} from "node:zlib";
import {writeFile} from "node:fs/promises";
const themes={
  yay:["#fff1c3","#ffb23d","M101 150q12 -23 24 0 M195 150q12 -23 24 0"],
  hug:["#fce4e1","#ff7970","M101 148q12 14 24 0 M195 148q12 14 24 0"],
  haha:["#ddf4ed","#44bba3","M103 135l20 12 -20 10 M217 135l-20 12 20 10"],
  night:["#e3e7fc","#9384df","M99 144q14 21 28 0 M193 144q14 21 28 0"]
};
function cat(theme){
  const [,accent,eyes]=themes[theme];
  return `<g stroke="#352838" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="160" cy="164" r="134" fill="${accent}" stroke="none"/>
    <path fill="#ffa347" d="M60 117Q53 30 75 34L131 75Q160 69 189 75L245 34Q267 30 260 117C310 218 232 253 160 253S10 218 60 117Z"/>
    <path fill="#fff5d8" stroke="none" d="M91 199Q85 151 160 155T229 199Q213 233 160 233T91 199"/>
    <path stroke="#c36636" d="M139 89l3 12m18 -15v20m21 -17l-3 12"/>
    <path d="${eyes}" fill="none"/>
    <path fill="#352838" d="M153 164h14l-7 6Z"/>
    <path fill="${theme==="haha"?"#fa848c":"none"}" d="${theme==="haha"?"M141 181h38q-19 55 -38 0Z":"M137 182q12 13 23 -4q11 17 23 4"}"/>
    <path stroke-width="5" d="M83 177l-43 -9m43 23l-40 8m194 -22l43 -9m-43 23l40 8"/>
    <path fill="#fff6dc" d="M88 272q-16 -44 24 -45t24 45ZM184 272q-16 -44 24 -45t24 45Z"/>
    <path stroke="none" fill="#fff" d="M35 40l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6ZM275 231l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6Z"/>
  </g>`;
}
const svg=(w,h,body)=>sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`));
const b64=bytes=>bytes.toString("base64");
const pack=data=>b64(deflateSync(data));
const portrait=b64(await svg(320,320,'<rect width="320" height="320" fill="#fff2da"/>'+cat("yay")).jpeg({quality:91}).toBuffer());
const stickers={},templates={};
for(const [key,[bg,accent]] of Object.entries(themes)){
  stickers[key]=b64(await svg(320,320,cat(key)).png().toBuffer());
  const pixels=await svg(640,380,`<rect width="640" height="380" fill="${bg}"/>
    <rect x="37" y="309" width="76" height="10" rx="5" fill="${accent}"/>
    <g transform="translate(363 54) scale(.85)">${cat(key)}</g>`).removeAlpha().raw().toBuffer();
  if(pixels.length!==640*380*3)throw Error("Unexpected channels");
  templates[key]={raw:pack(pixels),ink:[53,40,56]};
}
// Five columns, top bit at row zero.
const patterns={
  A:"7e0909097e",B:"7f49494936",C:"3e41414122",D:"7f4141221c",E:"7f49494941",F:"7f09090901",
  G:"3e41495172",H:"7f0808087f",I:"417f41",J:"2040413f01",K:"7f08142241",L:"7f40404040",
  M:"7f020c027f",N:"7f0408107f",O:"3e4141413e",P:"7f09090906",Q:"3e4151215e",R:"7f09192946",
  S:"2649494932",T:"01017f0101",U:"3f4040403f",V:"1f2040201f",W:"7f2018207f",X:"6314081463",
  Y:"0304780403",Z:"6151494543",0:"3e5149453e",1:"427f40",2:"6251494946",3:"2241494936",
  4:"1814127f10",5:"2745454539",6:"3e49494932",7:"0171090503",8:"3649494936",9:"264949493e",
  "!":"5f","?":"0201510906",".":"40",",":"4020",":":"24",";":"4024","'":"03",'"':"030003",
  "/":"6010080403","-":"080808","+":"081c0808","=":"14141414","(":"1c2241",")":"41221c",
  "#":"147f147f14","$":"24497f4912","%":"6313086463","&":"3649552250","*":"14083e0814",
  "_":"40404040","|":"7f","~":"08040810","^":"0402010204",92:"0304081060",96:"0102"
};
const letters={};
for(let n=33;n<=126;n++){
  const ch=String.fromCharCode(n);
  const bits=Buffer.from(patterns[ch.toUpperCase()]||patterns[n]||"7f41417f","hex");
  const w=bits.length*6, mask=Buffer.alloc(w*64);
  for(let x=0;x<w;x++)for(let y=0;y<42;y++)if(bits[Math.floor(x/6)]&(1<<Math.floor(y/6)))mask[(y+10)*w+x]=255;
  letters[ch]=[w,b64(mask)];
}
const alphabet=pack(JSON.stringify(letters));
for(const [file,values] of [["card-art",{portrait,templates,alphabet}],["stickers",{stickers}]]){
  await writeFile(new URL("./"+file+".js",import.meta.url),Object.entries(values).map(([k,v])=>"export const "+k+" = "+JSON.stringify(v)+";\n").join(""));
}
