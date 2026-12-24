// A temporary data root, synthetic services, and an ephemeral loopback SSH peer.
// Never open installed user data or send a real OAuth/model/platform request.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=name=>import(pathToFileURL(resolve(name)));
const {manager}=await load('manager.mjs');
const {start}=await load('preview.js');
const {personal}=await load('release-info.js');
const edition=personal?'Personal':'Community';
assert.equal(process.argv[2],edition);
const root=mkdtempSync(join(tmpdir(),'alex-manager-'));
const local=join(root,'computer');
const original=globalThis.fetch;
globalThis.WebSocket=class extends EventTarget{send(){}close(){}};
globalThis.fetch=async url=>{
  const u=new URL(url);
  if(u.hostname==='model.invalid'){
    if(u.pathname==='/v1/models')return Response.json({data:[{id:'demo'}]});
    if(u.pathname.endsWith('/chat/completions'))return Response.json({choices:[{message:{content:'Hello!'}}]});
  }
  if(u.hostname==='ilinkai.weixin.qq.com'){
    if(u.pathname.endsWith('/get_bot_qrcode'))return Response.json({qrcode:'demo',qrcode_img_content:'test'});
    if(u.pathname.endsWith('/get_qrcode_status'))return Response.json({status:'confirmed',ilink_user_id:'wx-owner',bot_token:'wx-demo'});
    if(u.pathname.endsWith('/getupdates'))return Response.json({msgs:[]});
  }
  if(u.hostname==='api.bot.qq.com'){
    if(u.pathname.endsWith('getAppAccessToken'))return Response.json({access_token:'test',expires_in:3000});
    if(u.pathname==='/gateway')return Response.json({url:'wss://api.bot.qq.com/test'});
    if(u.pathname.endsWith('/messages'))return Response.json({id:'reply'});
  }
  throw Error('Unexpected network request');
};
const server=await start(join(root,'server'),{remote:true,terminal(){},code:process.cwd()});
let other=false;
async function transport(path,headers={},body){
  const r=await original(server.origin+path,body?{method:'POST',headers:{...(path==='/terminal-pair'?{}:{origin:server.origin}),'content-type':'application/json',...headers},body:JSON.stringify(body)}:{});
  if(!body){const html=await r.text();return other?html.replace('Alex '+edition,'Different edition'):html;}
  return {status:r.status,body:await r.json(),token:r.headers.get('x-private')};
}
const handoff=data=>transport('/terminal-pair',{'x-alex-tunnel':'1'},data).then(r=>r.body);
let service=manager(local,process.cwd(),transport,handoff);
let id=0;
const send=(op,args)=>service.handle({v:1,id:++id,op,edition,args});
async function call(route,op,extra={}){
  const r=await send('admin',{route,data:{op,...extra}});
  assert.equal(r.ok,true,[route,op,r.error].join(' '));
  assert.doesNotMatch(JSON.stringify(r),/wx-demo|example-key|example-secret|__Host-alex/);
  return r.value.payload;
}
const ctl=(op,args)=>call('control',op,args);
const credentials={base:'https://model.invalid/v1',key:'example-key',model:'demo'};
async function bind(runtime,persist){
  const init=await call('init');
  const choice={nickname:'Sky',style:init.styles[0][0],level:init.levels[0][0]};
  const data={credentials,choice,persist,extras:{}};
  assert.deepEqual((await call('models',undefined,data)).names,['demo']);
  assert.ok((await call('probe',undefined,{...data,consent:true})).elapsedMs>=0);
  assert.equal((await call('connect',undefined,data)).greeting,'Hello!');
  await call('reset');
  const report=await ctl('diagnose',{...data,scope:'draft',tryMain:true});
  assert.equal(report.rows.length,6);
  assert.equal((await ctl('probeFeature',{ticket:report.ticket,key:'chat',consent:true})).mode,'passed');
  await ctl('closeChecks',{ticket:report.ticket});
  const first=await ctl('wx',data);
  assert.match(first.image,/^data:image\/png;base64,/);
  await ctl('cancel',{job:first.job});
  assert.equal((await ctl('status')).active,undefined);
  const {job}=await ctl('wx',data);
  assert.ok((await ctl('poll',{job})).wx);
  const result=await ctl('qq',{appId:'12345',secret:'example-secret',join:true});
  assert.ok(result.pair);
  await runtime.chat.qq.handle({id:crypto.randomUUID(),author:{user_openid:'test_owner'},content:'/pair '+result.pair});
  assert.ok((await ctl('status')).paired);
  const before=await ctl('status');
  const media={speech:{base:'https://model.invalid/v1',model:'demo-tts',voice:'example',key:'example-secret',consent:true}};
  const enabled=await ctl('update',{choice,extras:{},services:media});
  assert.equal(enabled.services.speech.model,'demo-tts');
  assert.equal(enabled.model,before.model);
  assert.deepEqual(enabled.settings,before.settings);
  assert.ok(enabled.paired&&enabled.wx);
  const test=await ctl('diagnose',{scope:'live'});
  const tts=test.rows.find(r=>r.key==='speech');
  assert.ok(tts.independent&&tts.mode==='test'&&tts.model==='demo-tts');
  await ctl('closeChecks',{ticket:test.ticket});
  const reverted=await ctl('update',{choice,extras:{speechModel:'disabled'},services:{speech:null}});
  assert.ok(!reverted.services.speech&&reverted.wx&&reverted.paired);
  assert.deepEqual(reverted.settings,before.settings);
  console.log('PASS targeted speech repair and removal preserve main model, other preferences and dual binding');
  assert.equal((await send('dashboard')).error,'locked');
  await call('desktop','prepare');
  const pending=await call('desktop','start');
  await call('desktop','cancel',{request:pending.id});
  const grant=await call('desktop','start');
  assert.equal((await call('desktop','poll',{request:grant.id})).approved,undefined);
  assert.ok(await runtime.chat.confirmDesktop({},grant.code));
  assert.ok((await call('desktop','poll',{request:grant.id})).approved);
  assert.equal((await send('dashboard')).value.model,'demo');
  assert.ok((await send('profile')).ok);
  const backup=data=>send('action',{name:'backupStart',data});
  const input={attachments:false,password:'Test only '+crypto.randomUUID()};
  assert.equal((await backup(input)).error,'verify');
  const verification=await runtime.chat.profiles.issueVerification();
  const code=verification.match(/AX-[A-Z0-9-]{14}/)?.[0];
  assert.ok(code);
  assert.equal((await backup({...input,code:'invalid'})).error,'forbidden');
  const firstPage=await backup({...input,code});
  assert.equal(firstPage.value?.payload.more,true,firstPage.error);
  let details=firstPage.value.payload;
  while(details.more)details=(await send('action',{name:'next',data:{}})).value.payload;
  assert.equal(details.name,'Alex.alexbackup');
  assert.ok(details.size>32);
  await send('action',{name:'cancel',data:{}});
  assert.equal((await backup({...input,code})).error,'conflict');
  console.log('PASS authenticated backup challenge, invalid code retry, download and one-time consumption');
  await call('detach');
  assert.equal((await send('profile')).error,'locked');
  assert.ok((await call('desktop','resume')).approved);
  const ticket=(await runtime.chat.profiles.issue(false)).match(/ALX1[a-f0-9]{48}/)[0];
  assert.ok((await call('ticket',undefined,{ticket})).approved);
  assert.equal((await send('admin',{route:'ticket',data:{ticket}})).error,'ticket');
  assert.ok((await send('settings')).ok);
  assert.ok((await call('desktop','resume')).approved);
  assert.equal((await send('exampleVerify')).error,'locked');
  assert.equal((await send('fixtureApproval')).error,'locked');
}
try{
  assert.equal((await ctl('status')).saved,false);
  assert.equal((await send('admin',{route:'control',data:{op:'deviceStart'}})).error,'unsupported');
  await bind(service.spaces.current.runtime,true);
  await call('bots','rename',{from:'main',to:'main',label:'Test One'});
  await call('bots','create',{from:'main'});
  const second=(await call('bots','list')).current;
  assert.notEqual(second,'main');
  assert.equal((await send('profile')).error,'locked');
  await call('bots','select',{from:second,to:'main'});
  assert.equal((await call('bots','list')).bots.find(b=>b.id==='main').label,'Test One');
  assert.ok((await call('desktop','resume')).approved);
  const scope={from:'main',to:'main',action:'toggle'};
  const p=await call('bots','previewLife',scope);
  await call('bots','confirmLife',{...scope,ticket:p.ticket,confirm:'',accept:true});
  assert.equal((await ctl('status')).running,false);
  await service.close();
  service=manager(local,process.cwd(),transport,handoff);
  assert.equal((await ctl('resumeSaved')).running,false);
  await ctl('start');
  assert.ok((await call('desktop','resume')).approved);
  assert.ok((await send('settings')).ok);
  assert.ok((await send('logout')).ok);
  assert.equal((await send('dashboard')).error,'locked');
  assert.ok(!(await call('desktop','resume')).approved);
  for(other of [true,false]){
    const request=await call('ssh','manual');
    assert.ok(server.confirm(request.code));
    const r=await send('admin',{route:'ssh',data:{op:'pair',id:request.id}});
    if(other)assert.equal(r.error,'serverMismatch');
    else assert.ok(r.value?.payload.connected,r.error);
  }
  assert.equal((await call('init')).remote,true);
  await bind(server.runtime,false);
  const remoteScope={from:'main',to:'main',action:'destroy'};
  const pending=await call('bots','previewLife',remoteScope);
  assert.equal((await send('admin',{route:'bots',data:{...remoteScope,op:'confirmLife',ticket:pending.ticket,accept:true,confirm:'incorrect'}})).ok,false);
  assert.ok((await ctl('status')).running);
  const valid=await call('bots','previewLife',remoteScope);
  await call('bots','confirmLife',{...remoteScope,ticket:valid.ticket,accept:true,confirm:valid.confirm});
  assert.ok(!(await ctl('status')).active);
  await call('ssh','disconnect');
  assert.equal((await send('dashboard')).error,'locked');
  assert.equal((await call('init')).remote,false);
  assert.ok(existsSync(join(local,'.alex-local')));
  console.log('PASS',edition,'model, diagnostics, cancelled QR, wx + QQ, authorization, bot switching, stop, saved restart, logout, SSH handshake and edition refusal');
}finally{
  await service.close();server.server.closeAllConnections();await server.retire();
  rmSync(root,{recursive:true,force:true});
}
