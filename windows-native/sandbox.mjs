// Offline fixture only. No account, existing data root or network listener.
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {robotSpaces} from './bots.js';
import {desktopAccess} from './private.js';

export async function openSandbox(){
  const root=join(tmpdir(),'alex-native-fixture-'+crypto.randomUUID());
  if(existsSync(root))throw Error('fixture already exists');
  const spaces=robotSpaces(root,false,process.cwd());
  const {runtime}=spaces.current;
  try{
    runtime.open(false);
    await runtime.start({
      instance:'fixture',settings:{speaking:true,companion:true,think:true},model:{API_BASE:'https://model.invalid/v1',API_KEY:'local-fixture-only',MODEL:'Demo English'},
      wx:{OWNER:'test-owner',WX_TOKEN:'test-token',BINDING_ID:'fixture',WX_ORIGIN:'https://ilinkai.weixin.qq.com'},
      qq:{owner:'synthetic',appId:'12345',appSecret:'fixture-only',single:true}
    },false);
    spaces.rename({from:'main',to:'main',label:'英语伙伴'});
    const chat=runtime.chat;
    await runtime.db.put(chat.qq.key,{...(await chat.qq.load()),newChannel:false,active:true,memoryOff:false,learningOff:false});
    const raw=await runtime.db.get('state');
    raw.memoryOff=false;
    raw.learningOff=false;
    raw.nextNoteId=2;
    raw.notes=[{id:1,quote:'I like jazz and photography.',kind:'interest',origin:'WeChat',date:'2026-01-01'},
      {id:2,quote:'I’m practicing everyday English.',kind:'manual',origin:'WeChat',date:'2026-01-02'}];
    await runtime.db.put('state',raw);
    await chat.journal.open(raw,'WeChat');
    const {archive}=chat.journal.views.get(raw);
    archive.enable(raw);
    const lines=['I finally took my camera out today.','Did you get a good shot?','A little jazz club just before sunset.','That sounds like the start of a great photo series.'];
    const topics=[
      ['How was your Saturday?','I took the long way home through the park.'],
      ['I found a quiet café by the river.','Sounds like a good spot to read.'],
      ['Any plans for tonight?','I might catch a live show.'],
      ['I can finally play that jazz riff!','That tricky bit at the end too?'],
      ['Let’s try a road trip.','Mountains or coast?'],
      ['Do you remember our first trip?','That sunrise was worth the early alarm.'],
      ['I’m thinking of trying a new lens.','What would you like to shoot?']
    ];
    const now=Date.now();
    for(let day=29;day>=1;day--){
      archive.append(topics[day%topics.length].map((content,i)=>({content,platform:day%2?'QQ':'WeChat',
        at:now-day*86400000+i*1000,role:i%2?'assistant':'user'})));
      if(day!==9)for(let i=0;i<6+(day*19)%33;i++)chat.operations.record(false,i%6===0?'tts':i%7===0?'vision':i%5===0?'listen':'chat',null,
          day===12?{}:{metered:1,tokens:235+day%4*180+i},now-day*86400000);
    }
    // Split the same day across adjacent batches to exercise date separators.
    archive.append([{content:'Did you get out for a walk?',platform:'WeChat',at:now-300000,role:'assistant'}]);
    archive.append(lines.map((content,i)=>({content,platform:i<2?'WeChat':'QQ',at:now-(4-i)*60000,role:i%2?'assistant':'user'})));
    chat.operations.record(false,'tick',null,{},now);
    chat.operations.record(false,'poll',null,{},now);
    for(let i=0;i<24;i++)chat.operations.record(false,i<14?'chat':i<19?'tts':i<22?'listen':'vision',null,{metered:1,tokens:500+i},now);
    // Allow the same approval handler to run without starting the listener.
    runtime.running=true;
    return {spaces,async approve(){
      const request=await desktopAccess(runtime,{op:'start'});
      if(!await chat.confirmDesktop({},request.code))throw Error('approval');
      return desktopAccess(runtime,{op:'poll',request:request.id});
    },close};
  }catch(error){await close();throw error}
  async function close(){
    await spaces.close();
    if(existsSync(root))throw Error('Unexpected persistent fixture');
  }
}
