import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const edition=process.argv[2];
assert.ok(['Community','Personal'].includes(edition));
const other=edition==='Community'?'Personal':'Community';
const call=input=>spawnSync(process.execPath,['probe.mjs'],{input,encoding:'utf8',timeout:10000,windowsHide:true});
const sequence=['hello','dashboard','fixtureApproval','dashboard','history','memory','settings','backup','profile','delete','logout','dashboard']
 .map((op,i)=>({v:1,id:i+1,instance:'main',edition,op}));
const frames=[{...sequence[0],edition:other},...sequence.slice(0,3),sequence[2],{...sequence[3],instance:'other'},
 {...sequence[3],id:5,path:'invalid'},...sequence.slice(3).map(r=>({...r,id:r.id+2}))];
const test=call(frames.map(x=>JSON.stringify(x)+'\n').join(''));
assert.equal(test.status,0);
assert.doesNotMatch(test.stdout,/local-fixture-only|test-token|ALX1|__Host-alex|[a-f0-9]{40}|API_KEY/i);
const rows=test.stdout.trim().split('\n').map(line=>JSON.parse(line));
assert.deepEqual(rows.map(r=>r.ok||r.error),['protocol',true,'locked',true,'protocol','context','protocol',
 true,true,true,true,true,true,'unsupported',true,'locked']);
assert.equal(rows[7].value.tokens,12276);
for(const bad of ['{\n','x'.repeat(65537),'{}'])assert.equal(call(bad).status,2);
console.log('PASS',edition,'protocol, edition, authorization, stale request, unknown fields, revoke, malformed frames');
const {cloudSession}=await import(pathToFileURL(resolve('cloud-session.mjs')));
const {createBridge}=await import(pathToFileURL(resolve('bridge.mjs')));
const ticket='ALX1'+'a'.repeat(48),session='e'.repeat(64);
let requests=0;
const cloud=cloudSession(async(origin,path,raw,cookie)=>{
  requests++;
  assert.equal(origin,'https://test.invalid');
  if(path==='/api/login'){
    assert.equal(cookie,undefined);
    assert.deepEqual(JSON.parse(raw),{ticket});
    return Response.json({},{headers:{'Set-Cookie':'__Host-alex='+session+'; Secure; HttpOnly'}});
  }
  assert.equal(cookie,'__Host-alex='+session);
  if(path==='/api/read')return Response.json({revision:'1',fields:{nickname:'Sky'},shareQQ:true});
  if(path==='/api/save'){
    const body=JSON.parse(raw);
    assert.equal(body.shareQQ,true);
    return Response.json({revision:'2',fields:body.fields,shareQQ:true});
  }
  return new Response(null,{status:401});
});
const bridge=createBridge(edition,null,cloud);
let seq=0;
const send=(op,args)=>bridge({edition,id:++seq,instance:'cloud',v:1,op,args});
assert.equal((await send('hello')).value.sandbox,false);
assert.equal((await send('fixtureApproval')).error,'locked');
for(const origin of ['http://test.invalid','https://user@test.invalid','https://127.0.0.1','https://test.invalid:444','https://test.invalid/path']){
  assert.equal((await send('login',{link:origin+'/profile#'+ticket})).error,'ticket');
}
assert.equal(requests,0);
assert.ok((await send('login',{link:'https://test.invalid/profile#'+ticket})).ok);
assert.equal((await send('profile')).value.rows[0].text,'Sky');
const fields={nickname:'Max',english:'',interests:'',style:'',about:'',recent:''};
assert.equal((await send('saveProfile',{revision:'bad',fields})).error,'conflict');
assert.equal((await send('saveProfile',{revision:'1',fields})).value.rows[0].text,'Max');
assert.equal((await send('dashboard')).error,'locked');
assert.equal((await send('profile')).error,'locked');
assert.equal(requests,4);
console.log('PASS cloud login, strict target, sharing, revision conflict, expiry');

for(const [reported,fallback,expected] of [['active-main','other','active-main'],[undefined,'live-bot','live-bot'],[undefined,undefined,null]]){
  const api=createBridge(edition,null,{
    login:async()=>true,runtimeModel:async()=>fallback,
    request:async(_,data)=>Response.json(data.op==='operations'?{
      model:reported,AUDIO_MODEL:'voice-only',total:{calls:1,failed:0},daily:{},status:{},costs:[],now:Date.now()
    }:{notes:[],total:0})
  });
  const request=(id,op)=>api({edition,id,instance:'cloud',v:1,op});
  await request(1,'hello');await request(2,'login');
  const report=await request(3,'dashboard');
  assert.equal(report.value.model,expected);
  assert.equal(report.value.calls,1);
}
console.log('PASS model precedence, same-bot runtime fallback, no guesses for old cloud deployments');

const {openSandbox}=await import(pathToFileURL(resolve('sandbox.mjs')));
const isolated=await openSandbox();
try{
  const local=createBridge(edition,isolated,null);
  let id=0;
  const act=(op,args)=>local({edition,id:++id,instance:'main',v:1,op,args});
  await act('hello');await act('fixtureApproval');
  assert.equal((await act('enableArchive',{})).error,'invalid');
  assert.equal((await act('enableArchive',{importRecent:true})).error,'conflict');
  const screen=(await act('dashboard',{days:30})).value;
  assert.equal(screen.services.reduce((sum,s)=>sum+s.calls,0),screen.calls);
  assert.ok(screen.trend.some(d=>d.calls==null)&&screen.trend.some(d=>d.partial));
  assert.equal((await act('dashboard',{days:3})).error,'invalid');
  const history=(await act('history',{})).value;
  const target=history.rows.at(-1);
  const day=history.rows.filter(r=>r.day).at(-1).day;
  assert.ok(target.platform==='QQ'&&!target.mine);
  assert.ok((await act('history',{around:target.id})).value.rows.some(r=>r.anchor));
  assert.ok((await act('history',{day,platform:'QQ'})).value.rows.some(r=>r.id===target.id));
  const preview=(await act('preview',{target:'message',id:target.id,linked:false})).value;
  assert.equal(preview.archive,1);
  assert.equal((await act('remove',{revision:'stale'})).error,'conflict');
  assert.equal((await act('remove',{revision:preview.revision})).error,'conflict');
  const current=(await act('preview',{target:'message',id:target.id,linked:false})).value;
  assert.ok((await act('remove',{revision:current.revision})).ok);
  assert.equal((await act('dashboard')).value.archive,screen.archive-1);
  assert.equal((await act('setting',{key:'memory',value:false})).error,'invalid');
  assert.equal((await act('preview',{target:'all',id:1,linked:true})).error,'invalid');
  const settings=(await act('settings')).value.rows;
  for(const row of settings.filter(r=>r.action)){
    assert.ok((await act('setting',{key:row.key,value:!row.on})).ok);
    assert.equal((await act('settings')).value.rows.find(r=>r.key===row.key).on,!row.on);
  }
  const invoke=async(name,data={},err)=>{
    const r=await act('action',{name,data});
    assert.equal(r.error,err,name+' '+r.error);return r.value?.payload;
  };
  const verified=async(name,data={})=>{
    await invoke(name,data,'verify');
    const code=(await isolated.spaces.current.runtime.chat.profiles.issueVerification()).match(/AX-[A-Z0-9-]{14}/)[0];
    return invoke(name,{...data,code});
  };
  const health=await invoke('health');
  assert.equal(health.model,'Demo English');
  assert.ok(health.activity.chat.ok&&health.activity.speech.ok&&!health.activity.pdf);
  assert.doesNotMatch(JSON.stringify(health),/fixture-only|test-token|camera|traffic|daily/);
  isolated.spaces.current.runtime.chat.operations.record(false,'tts',{status:403});
  const failed=(await invoke('health')).activity.speech;
  assert.equal(failed.reason,'access');assert.equal(failed.ok,false);
  assert.equal(failed.failed,1);
  console.log('PASS authorized activity, missing evidence, most recent speech error and data minimization');
  const channels=(await invoke('channels')).channels;
  const changed={platform:'WeChat',revision:channels.WeChat.revision,values:{...channels.WeChat.values,morning:true,morningTime:'09:15'}};
  await invoke('channel',changed);
  assert.equal((await invoke('channels')).channels.QQ.values.morningTime,'09:15');
  await invoke('channel',changed,'conflict');
  const companion=await invoke('companion');
  const patch={revision:companion.revision,values:{...companion.values,custom:['jazz']}};
  await invoke('setCompanion',patch,'invalid');
  await invoke('setCompanion',{...patch,consent:true});
  assert.deepEqual((await invoke('companion')).values.custom,['jazz']);
  assert.equal((await invoke('wordAdd',{text:'intricate\nmeticulous'})).added,2);
  assert.equal((await invoke('wordAdd',{text:'intricate\nmeticulous'})).added,0);
  assert.equal((await invoke('words',{page:0})).total,2);
  await invoke('speakingPause',{value:true});
  assert.ok((await invoke('speaking',{page:0})).paused);
  const collect=async first=>{
    let page=first;
    while(page.more)page=await invoke('next');
    const chunks=[];
    for(let offset=0;offset<page.size;){
      const next=await invoke('downloadPart',{offset});
      chunks.push(Buffer.from(next.data,'base64'));offset=next.offset;
    }
    return Buffer.concat(chunks);
  };
  const exported=await collect(await verified('exportStart',{format:'json',platform:'QQ'}));
  const messages=JSON.parse(exported);
  assert.ok(messages.length&&messages.every(m=>m.platform==='QQ'));
  const password='Only for testing '+crypto.randomUUID();
  const contents=await collect(await verified('backupStart',{password,attachments:true}));
  const upload=async()=>{
    await invoke('uploadStart',{size:contents.length});
    for(let offset=0;offset<contents.length;offset+=30000)
      await invoke('uploadPart',{offset,data:contents.subarray(offset,offset+30000).toString('base64')});
  };
  await upload();await invoke('restoreInspect',{password:'wrong'},'damaged');
  await upload();const inspect=await invoke('restoreInspect',{password});
  assert.equal(inspect.target.counts.words,2);
  await verified('restoreStart',{id:inspect.id});
  const spaces=await invoke('spaces');
  assert.equal(spaces.space,'original');
  assert.equal(spaces.spaces.length,1);
  await verified('dropSpace',{id:spaces.spaces[0].id});
  assert.equal((await invoke('spaces')).spaces.length,0);
  const plan=await invoke('rangePreview',{target:'range',start:day,end:day,platform:'WeChat'});
  await verified('rangeRemove',{id:plan.id});
  await verified('wordClear');
  assert.equal((await invoke('words',{page:0})).total,0);
  console.log('PASS channels, consent, growth, word deduplication, verified export, encrypted backup, wrong password, staged restore, drop copy, scoped removal');
}finally{await isolated.close()}
console.log('PASS usage aggregation, missing data, date and platform filters, scoped deletion, settings read-back');
