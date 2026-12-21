// This self-contained function also runs in the private web page.
// ALEXBAK1 | 16-byte salt | 8-byte nonce prefix | framed AES-GCM records.
// A final authenticated null distinguishes completion from a truncated file.
export const backupCodecSource=String.raw`function backupCodec(){
  const utf=new TextEncoder(), magic="ALEXBAK1";
  const decode=new TextDecoder("utf-8",{fatal:true});
  const word=n=>{
    const buf=new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0,n);
    return buf;
  };
  const ensure=ok=>{if(!ok)throw Error("Invalid backup file")};
  const params=(header,i)=>{
    ensure(i<4294967296);
    const iv=new Uint8Array(12);
    iv.set(header.subarray(24));iv.set(word(i),8);
    return {name:"AES-GCM",iv,additionalData:header,tagLength:128};
  };
  async function derive(password,header){
    const raw=await crypto.subtle.importKey("raw",utf.encode(password),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",salt:header.slice(8,24),iterations:600000,hash:"SHA-256"},
      raw,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function chain(previous,part){
    const bytes=await crypto.subtle.digest("SHA-256",utf.encode(JSON.stringify([previous,part])));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function writer(password){
    const header=crypto.getRandomValues(new Uint8Array(32));
    header.set(utf.encode(magic));
    const key=await derive(password,header),chunks=[header];
    let index=0,finished=false;
    return async part=>{
      ensure(!finished);
      const data=utf.encode(JSON.stringify(part));
      ensure(data.length<=750000);
      const ciphertext=await crypto.subtle.encrypt(params(header,index++),key,data);
      chunks.push(word(ciphertext.byteLength),ciphertext);
      if(part===null){
        finished=true;
        return new Blob(chunks,{type:"application/octet-stream"});
      }
    };
  }
  async function reader(file,password){
    const header=new Uint8Array(await file.slice(0,32).arrayBuffer());
    ensure(header.length===32&&decode.decode(header.slice(0,8))===magic);
    const key=await derive(password,header);
    return async visit=>{
      let offset=32,index=0,sum="",manifest;
      while(offset+4<=file.size){
        const size=new DataView(await file.slice(offset,offset+4).arrayBuffer()).getUint32(0);
        offset+=4;
        ensure(size>=17&&size<=750016&&offset+size<=file.size);
        const encrypted=await file.slice(offset,offset+size).arrayBuffer();
        offset+=size;
        const bytes=await crypto.subtle.decrypt(params(header,index),key,encrypted);
        const part=JSON.parse(decode.decode(bytes));
        if(part===null){
          ensure(index>0&&offset===file.size);
          return {header:manifest,length:index,sum};
        }
        if(!index){
          ensure(part.kind==="header"&&part.value?.version===1);
          manifest=part.value;
        }else if(visit)await visit(part,index);
        sum=await chain(sum,part);
        index++;
      }
      throw Error("Incomplete backup");
    };
  }
  return {writer,reader};
}`;
