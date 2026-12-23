import {randomBytes,randomInt} from "node:crypto";
import {request} from "node:http";

// Only a person at the running server's terminal can approve a request.
// The six digits select a pending request. They never authorize an HTTP call.
export function terminalPairing(prompt,issue,grant){
  const waiting=new Map();
  function prune(){
    for(const [id,item] of waiting)if(item.until<=Date.now())waiting.delete(id);
  }
  return {
    clear:()=>waiting.clear(),
    receive({op,id,channel}){
      prune();
      if(!prompt)return {reason:"noTerminal"};
      if(op==="begin"&&["wechat","qq","update","manage"].includes(channel)){
        if(waiting.size>=5)return {reason:"tooMany"};
        const id=randomBytes(32).toString("hex");
        let code;
        do{code=String(randomInt(100000,1000000))}while([...waiting.values()].some(v=>v.code===code));
        waiting.set(id,{channel,code,until:Date.now()+120000});
        prompt(channel);
        return {id,code};
      }
      const item=waiting.get(id);
      if(!item)return {reason:"linkExpired"};
      if(op==="cancel"){waiting.delete(id);return {cancelled:true}}
      if(op!=="poll")return {reason:"linkExpired"};
      if(!item.ticket)return {pending:true};
      waiting.delete(id);
      return {ticket:item.ticket,updateKey:grant?.(),channel:item.channel};
    },
    confirm(code){
      prune();
      for(const [id,item] of waiting){
        if(item.code!==code||item.ticket)continue;
        waiting.clear();
        item.ticket=issue(item.channel);
        item.until=Date.now()+30000;
        waiting.set(id,item);
        return true;
      }
      return false;
    }
  };
}

// Never accept a host, port, URL, command or redirect from the UI or peer.
// Use the loopback end of the user's SSH tunnel without proxying local credentials.
export async function throughTunnel({op,channel,id},port=47821){
  const valid=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
  if(op==="begin"?!["wechat","qq","update","manage"].includes(channel):!["poll","cancel"].includes(op)||!valid(id))
    return {reason:"linkExpired"};
  try{
    const result=await new Promise((resolve,reject)=>{
      const req=request({hostname:"127.0.0.1",port,path:"/terminal-pair",method:"POST",agent:false,
        headers:{"Content-Type":"application/json","X-Alex-Tunnel":"1"},signal:AbortSignal.timeout(4000)},res=>{
        res.on("error",reject);
        if(res.statusCode!==200||res.headers["content-type"]!=="application/json"){
          res.destroy();reject(Error("unexpected peer"));return;
        }
        let body="";
        res.setEncoding("utf8");
        res.on("data",part=>{body+=part;if(body.length>512)res.destroy(Error("response too large"))});
        res.on("end",()=>resolve(body));
      });
      req.on("error",reject);
      req.end(JSON.stringify(op==="begin"?{op,channel}:{op,id}));
    });
    const data=JSON.parse(result);
    if(["linkExpired","tooMany","noTerminal"].includes(data.reason))return {reason:data.reason};
    if(op==="begin"&&valid(data.id)&&typeof data.code==="string"&&/^[1-9]\d{5}$/.test(data.code))
      return {id:data.id,code:data.code};
    if(op==="poll"&&valid(data.ticket))return {ticket:data.ticket,...(valid(data.updateKey)?{updateKey:data.updateKey,channel:data.channel}:{})};
    if(op==="poll"&&data.pending===true)return {pending:true};
    if(op==="cancel"&&data.cancelled===true)return {cancelled:true};
  }catch{}
  return {reason:"noTunnel"};
}
