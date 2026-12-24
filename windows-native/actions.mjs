import {backupCodec} from './native-codec.mjs';

const fail=(reason='invalid')=>{throw Object.assign(Error(reason),{reason})};
const codec=backupCodec();
const platform=s=>s==='WeChat'?'微信':'QQ';
const time=m=>m.at?new Date(m.at+28800000).toISOString().slice(11,16):'';
const validPage=p=>Number.isSafeInteger(p)&&p>=0&&p<=100000;
const summary=h=>({counts:h.counts,created:h.created,attachments:h.attachments,shared:h.shared,profile:typeof h.profile==='number'?h.profile:Object.keys(h.profile?.fields||{}).length});
const limit=512*1024*1024;
export function actions(read){
  const api=(op,body={})=>read('manage',{...body,op});
  let upload,download,restore,job,plan;
  const reset=()=>{upload=download=restore=plan=job=undefined};
  async function startFile(blob,name){
    if(blob.size>limit)fail('oversize');
    download={blob,name,offset:0};
    return {name,size:blob.size};
  }
  function consume(){
    if(!upload||upload.bytes!==upload.size)fail();
    const file=new Blob(upload.parts);
    upload=null;
    return file;
  }
  async function action(op,a){
    switch(op){
      case 'health':{
        // Only aggregate evidence from the currently authorized instance.
        // Do not equate past calls with a live test of today's model or delivery.
        const report=await api('operations',{days:7});
        const activity={};
        for(const [feature,kind] of Object.entries({chat:'chat',vision:'vision',audio:'listen',speech:'tts',image:'draw',pdf:'pdf'})){
          const stat=report.services?.[kind];
          if(!Number.isSafeInteger(stat?.calls)||stat.calls<1||!Number.isSafeInteger(stat.failed)||
            stat.failed<0||stat.failed>stat.calls||typeof stat.ok!=='boolean'||!Number.isSafeInteger(stat.at))continue;
          const issue=report.issue;
          const reason=issue?.kind===kind&&issue.at===stat.at&&!stat.ok&&
            ['access','limit','service','rejected','timeout','format','network','other'].includes(issue.reason)?issue.reason:undefined;
          activity[feature]={calls:stat.calls,failed:stat.failed,ok:stat.ok,at:stat.at,reason};
        }
        const model=typeof report.model==='string'&&/^[a-z0-9_@.:/+ -]{1,160}$/i.test(report.model)?report.model.trim():undefined;
        return {activity,partial:!!report.partial,model};
      }
      case 'calendar':return api('calendar',{q:a.q,platform:a.platform,month:a.month});
      case 'channels':{
        const {channels}=await api('channels');
        const s=await api('summary');
        return {channels,single:s.single,shared:s.shared,features:s.features};
      }
      case 'channel':{
        if(!['WeChat','QQ'].includes(a.platform)||!a.revision)fail();
        return api('channel',{platform:a.platform,values:a.values,revision:a.revision,secondary:a.secondary});
      }
      case 'companion':return api(op);
      case 'setCompanion':{
        const old=await api('companion');
        if(old.revision!==a.revision)fail('conflict');
        if(JSON.stringify(a.values?.custom)!==JSON.stringify(old.values.custom)&&a.values?.custom?.length&&a.consent!==true)fail();
        return api(op,{revision:a.revision,values:a.values,resume:a.resume===true});
      }
      case 'words':case 'speaking':
        if(!validPage(a.page))fail();
        return api(op,{page:a.page});
      case 'wordAdd':if(typeof a.text!=='string'||Buffer.byteLength(a.text)>7000)fail();return api(op,{text:a.text});
      case 'wordPause':case 'speakingPause':return api(op,{value:a.value});
      case 'speakingDelete':return api(op,{id:a.id});
      case 'wordRemove':return api(op,{word:a.word});
      case 'wordClear':case 'speakingClear':return api(op,{code:a.code});
      case 'pauseMemory':return api('setting',{key:'memory',value:false,code:a.code});
      case 'clearProfile':return read('delete',{revision:a.revision,code:a.code});
      case 'spaces':{
        const {space,spaces,current}=await api('spaces');
        return {space,current:summary(current),spaces:spaces.map(s=>({id:s.id,...summary(s)}))};
      }
      case 'switchSpace':case 'dropSpace':return api(op,{id:a.id,code:a.code});
      case 'rangePreview':{
        plan=null;
        if(!['range','recent','all'].includes(a.target))fail();
        const scope=a.target==='range'?{target:a.target,start:a.start,end:a.end,platform:a.platform}:{target:a.target};
        const p=await api('preview',scope);
        plan={scope,signature:p.signature,until:Date.now()+300000,id:crypto.randomUUID()};
        return {id:plan.id,archived:p.archived,recent:p.recent,notes:p.notes.length,speaking:p.speaking,examples:p.examples?.slice(0,5)};
      }
      case 'rangeRemove':{
        if(!plan||plan.id!==a.id||plan.until<=Date.now())fail('conflict');
        const result=await api('remove',{...plan.scope,signature:plan.signature,code:a.code});
        plan=null;return result;
      }
      case 'uploadStart':
        reset();
        if(!Number.isSafeInteger(a.size)||a.size<1||a.size>limit)fail('oversize');
        upload={size:a.size,bytes:0,parts:[]};return {};
      case 'uploadPart':{
        if(!upload||a.offset!==upload.bytes||typeof a.data!=='string'||a.data.length>48000)fail();
        const part=Buffer.from(a.data,'base64');
        if(!part.length||upload.bytes+part.length>upload.size)fail();
        upload.parts.push(part);upload.bytes+=part.length;return {};
      }
      case 'wordFile':{
        const file=consume();
        if(file.size>4194304||!['application/pdf','image/jpeg','image/png','image/webp'].includes(a.mime)||a.consent!==true)fail();
        return read('word-file',{file:'data:'+a.mime+';base64,'+Buffer.from(await file.arrayBuffer()).toString('base64')});
      }
      case 'restoreInspect':{
        restore=null;
        const file=consume();
        let reader,details;
        try{reader=await codec.reader(file,a.password);details=await reader()}catch{fail('damaged')}
        const {owner,current}=await api('spaces'),h=details.header;
        const accepts=current.accepted?.some(s=>s.owner===h.owner&&s.shared===h.shared)??(owner===h.owner);
        if(!accepts||current.shared!==h.shared&&!(current.single&&current.shared&&h.shared===false))fail('owner');
        restore={reader,details,id:crypto.randomUUID(),until:Date.now()+300000};
        return {id:restore.id,current:summary(current),target:summary(h)};
      }
      case 'restoreStart':{
        if(!restore||restore.id!==a.id||restore.until<=Date.now())fail('conflict');
        const {id}=await api('restore',{...restore.details,code:a.code});
        if(!id)fail();
        job={id,type:'restore'};
        try{
          await restore.reader((part,index)=>read('backup-part',{id,index,part}));
          await api('restoreFinish',{id});
          return {done:true};
        }catch(e){await api('restoreCancel',{id}).catch(()=>{});throw e}
        finally{job=restore=null}
      }
      case 'backupStart':{
        if(typeof a.password!=='string'||a.password.trim().length<6||a.password.length>256)fail();
        const first=await api('backup',{attachments:a.attachments===true,code:a.code});
        if(first.index!==0||!first.id||first.done)fail();
        const write=await codec.writer(a.password);
        await write(first.part);
        job={type:'backup',write,id:first.id,index:1};
        return {more:true,step:1};
      }
      case 'exportStart':{
        if(!['json','md'].includes(a.format))fail();
        const request={start:a.start||'',end:a.end||'',platform:a.platform||'',format:a.format,attachments:a.attachments===true};
        const first=await api('export',{...request,code:a.code});
        job={type:'export',request,first,parts:[],count:0,bytes:0};
        return action('next',{});
      }
      case 'next':{
        if(!job)fail('conflict');
        if(job.type==='backup'){
          const page=await api('backupNext',{id:job.id,index:job.index});
          if(page.index!==job.index||page.id!==job.id)fail();
          if(page.done){
            const file=await job.write(null);job=null;
            return startFile(file,'Alex.alexbackup');
          }
          await job.write(page.part);return {more:true,step:++job.index};
        }
        if(job.type!=='export')fail();
        const page=job.first??await api('export',{...job.request,after:job.after});
        job.first=null;
        const json=job.request.format==='json';
        for(const row of page.rows){
          const text=json?(job.count?',\n':'[')+JSON.stringify(row):
            '### '+(row.day||'日期未知')+' '+time(row)+' · '+platform(row.platform)+' · '+(row.role==='user'?'我':'Alex')+'\n\n    '+
            row.content.replaceAll('\n','\n    ')+'\n\n'+(row.file?'[附件]('+row.file+')\n\n':'');
          job.bytes+=Buffer.byteLength(text);
          if(job.bytes>limit)fail('oversize');
          job.parts.push(text);job.count++;
        }
        if(page.after){
          if(page.after<=(job.after||0))fail();
          job.after=page.after;
          return {more:true,step:job.count};
        }
        if(json)job.parts.push(job.count?']':'[]');
        const file=new Blob(job.parts),name='Alex-chat.'+job.request.format;
        job=null;return startFile(file,name);
      }
      case 'downloadPart':{
        if(!download||download.offset!==a.offset)fail();
        const current=download;
        const bytes=await current.blob.slice(a.offset,a.offset+512*1024).arrayBuffer();
        current.offset+=bytes.byteLength;
        if(current.offset>=current.blob.size)download=null;
        return {data:Buffer.from(bytes).toString('base64'),offset:current.offset};
      }
      case 'cancel':reset();return {};
      default:fail('unsupported');
    }
  }
  return action;
}
