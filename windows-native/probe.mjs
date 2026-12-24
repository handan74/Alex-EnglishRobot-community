// An installation host, a direct ticket session and a fixture are separate processes.
import {once} from 'node:events';
import {Server} from 'node:net';
import {personal} from './release-info.js';
import {createBridge} from './bridge.mjs';
import {cloudSession} from './cloud-session.mjs';

const offline=()=>{throw Error("Offline fixture")};
const control=process.argv[2]==='--manager';
if(!control){
  globalThis.fetch=offline;
  globalThis.WebSocket=class {constructor(){offline()}};
  Server.prototype.listen=offline;
}
const cloud=process.argv[2]==='--cloud';
const sandbox=cloud||control?null:await (await import('./sandbox.mjs')).openSandbox();
const setup=control?await import('./manager.mjs'):null;
const manager=control?setup.manager(setup.desktopRoot()):null;
const run=manager?.handle??createBridge(personal?'Personal':'Community',sandbox,cloud?cloudSession():null);
const limit=65536;
let buffer=Buffer.alloc(0);
try{
  for await(const chunk of process.stdin){
    buffer=Buffer.concat([buffer,chunk]);
    let end;
    while((end=buffer.indexOf(10))!==-1){
      if(end>limit)throw Error('limit');
      const message=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,end)));
      buffer=buffer.subarray(end+1);
      let response=Buffer.from(JSON.stringify(await run(message))+'\n');
      if(response.length>16*1024*1024)response=Buffer.from(JSON.stringify({v:1,id:message.id,ok:false,error:'oversize'})+'\n');
      if(!process.stdout.write(response))await once(process.stdout,'drain');
    }
    if(buffer.length>limit)throw Error('limit');
  }
  if(buffer.length)throw Error('incomplete');
}catch{process.exitCode=2}
finally{await sandbox?.close();await manager?.close()}
