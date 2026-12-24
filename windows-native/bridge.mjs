import {actions} from './actions.mjs';
const keys=['nickname','english','interests','style','about','recent'];
const serviceNames={chat:'文字聊天',vision:'看图',listen:'听原声',outreach:'主动陪伴',cards:'词卡',scan:'识词',pdf:'文档',tts:'语音合成',draw:'生图'};
const labels=['称呼','英语水平','兴趣爱好','相处方式','关于我','近况'];
const settings=['memory','learning','enabled','recall','images','audio'];
const summaryRows=s=>[['长期记忆',!s.memoryOff,s.memoryOff?'已暂停记忆，开启后可继续记住对话。':'关闭时需验证并清空近期对话，保留已有笔记和存档。'],
  ['自动学习',!s.memoryOff&&!s.learningOff,s.memoryOff?'请先开启长期记忆。':'让 Alex 从日常聊天中记住你的偏好和近况。'],
  ['聊天存档',s.settings.enabled,s.settings.initialized?'暂停期间的新对话不会在恢复时补存。':
    s.memoryOff?'请先恢复长期记忆。':'将导入现有近期记录并持续保存新聊天，直到主动删除。默认开启旧记录检索，相关文字可能发送给当前模型，不保留原件。'],
  ['旧记录检索',s.settings.recall,s.settings.initialized?'回忆旧话题时，相关聊天片段会交给当前模型。':'请先开启聊天存档。'],
  ['原图存档',s.settings.images,s.settings.initialized?'保留新图片原件，可能增加存储费用。':'请先开启聊天存档。'],
  ['语音存档',s.settings.audio,s.settings.initialized?'保留新语音原件，可能增加存储费用。':'请先开启聊天存档。']]
  .map(([title,on,meta],i)=>({title,text:on?'已开启':'已关闭',meta,key:settings[i],on:!!on,
    action:i===2&&!s.settings.initialized&&!s.memoryOff?'开启并导入':i===0&&on||i===1&&s.memoryOff||i>=2&&!s.settings.initialized?'':on?'关闭':'开启'}));
const stamp=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ');
const only=(obj,names)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>names.includes(k));
export function createBridge(edition,sandbox,remote){
  let hello=false,session,last=0,profile,confirmation;
  const runtime=sandbox?.spaces.current.runtime;
  const instance=remote?'cloud':'main';
  const ok=(id,value)=>({v:1,id,ok:true,value});
  const reject=(id,error)=>({v:1,id,ok:false,error});
  const execute=actions(read);
  async function read(path,body){
    const mapped=path==='backup-part'?'restorePart':path==='word-file'?'wordFile':null;
    const result=remote?await remote.request(path,body):await runtime.chat.fetch(new Request('https://internal/'+(mapped?'manage':path),{
      method:'POST',headers:{cookie:'__Host-alex='+session},body:JSON.stringify(mapped?{...body,op:mapped}:body)
    }));
    if(result.status===401){session=null;profile=null}
    if(result.status===202)throw Object.assign(Error('verify'),{reason:'verify'});
    if(result.status!==200)throw Object.assign(Error('read'),{status:result.status});
    return result.json();
  }
  return async request=>{
    const id=request?.id;
    if(!Number.isSafeInteger(id)||id<=last||request.v!==1||request.edition!==edition||
       !only(request,['v','edition','id','op','instance','args']))return reject(0,'protocol');
    last=id;
    const args=request.args??{};
    if(request.op==='hello'&&!hello){
      hello=true;
      const label=remote?'云端机器人':sandbox.spaces.list().find(b=>b.id===instance).label;
      return ok(id,{edition,instance,label,sandbox:!remote});
    }
    if(!hello||request.instance!==instance||(!remote&&sandbox.spaces.current.runtime!==runtime))return reject(id,'context');
    try{
      if(!session){
        if(remote&&request.op==='login'&&only(args,['link'])){
          if(!await remote.login(args.link))return reject(id,'ticket');
          session=true;
        }else if(!remote&&request.op==='fixtureApproval'){
          session=(await sandbox.approve()).session;
        }
        return session?ok(id,{approved:true}):reject(id,'locked');
      }
      switch(request.op){
        case 'exampleVerify':{
          if(remote||!sandbox)return reject(id,'unsupported');
          const text=await runtime.chat.profiles.issueVerification();
          return ok(id,{payload:{code:text.match(/AX-[A-Z0-9-]{14}/)?.[0]}});
        }
        case 'action':{
          if(!only(args,['name','data'])||typeof args.name!=='string')return reject(id,'invalid');
          const payload=await execute(args.name,args.data??{});
          if(args.name==='switchSpace'||args.name==='clearProfile'&&payload.revoked){session=null;profile=null;}
          return ok(id,{payload});
        }
        case 'dashboard':{
          const days=args.days??1;
          if(![1,7,30].includes(days)||!only(args,['days']))return reject(id,'invalid');
          const report=await read('manage',{op:'operations',days});
          const {total,shared,qqOnly,partial,daily,status,costs,now}=report;
          // Only the authenticated report or the active bot's own runtime knows
          // its chat model. Media routes and unsubmitted setup fields can differ.
          const validName=v=>typeof v==='string'&&/^[a-z0-9_@.:/+ -]{1,160}$/i.test(v)&&v.trim();
          const model=validName(report.model)||validName(await remote?.runtimeModel?.())||null;
          const summary=await read('manage',{op:'summary'});
          const trend=Array.from({length:days},(_,i)=>{
            const day=stamp(now-i*86400000).slice(0,10);
            const row=daily[day];
            return {day:day.slice(5),calls:row?.calls??null,tokens:row?.tokens??null,partial:(row?.metered??0)<row?.calls};
          }).reverse();
          const services=Object.entries(report.services||{}).filter(([,s])=>s.calls>0)
            .map(([key,s])=>({title:serviceNames[key]||'其他',calls:s.calls})).sort((a,b)=>b.calls-a.calls);
          const signal=key=>!status[key]?'暂无记录':now-status[key].at>180000?'更新延迟':status[key].ok?'正常':'异常';
          const cost=costs.map(c=>c.currency+' '+c.amount.toFixed(4)).join(' / ');
          return ok(id,{model,calls:total.calls,failed:total.failed,tokens:total.tokens,partial,trend,services,payload:report,
            cost:cost?(cost+(total.priced<total.calls?'（部分）':'')):'未知',updated:stamp(now),
            platform:!remote?'微信 · QQ':qqOnly?'QQ':shared?'微信 · QQ':'微信',
            archive:summary.total,notes:summary.notes.length,learning:summary.memoryOff?'已暂停':summary.learningOff?'手动维护':'自动学习',
            pulse:signal('tick'),wx:qqOnly?null:signal('poll'),qq:!remote?'模拟连接':shared||qqOnly?report.connected?'已连接':'未连接':null});
        }
        case 'history':{
          if(!only(args,['q','platform','day','before','after','around']))return reject(id,'invalid');
          const {q='',platform='',day='',before=0,after=0,around=0}=args;
          if([before,after,around].filter(Boolean).length>1)return reject(id,'invalid');
          const page=await read('manage',{op:'list',q,platform,start:day,end:day,before,after,around});
          const chosen=around?page.rows:after?page.rows.slice(0,30):page.rows.slice(-30);
          const rows=chosen.map((r,i)=>{
            const date=r.day||'日期未知',mine=r.role==='user';
            const details=[r.at?stamp(r.at).slice(11):'',r.legacy?'导入的旧记录':'',r.quoted?'引用':'',
              r.kind==='voice'?mine?'语音转写':'音频':r.kind==='image'?'图片':'',r.clipped?'原记录已截短':'',
              r.status==='unconfirmed'?'发送未确认':''].filter(Boolean).join(' · ');
            return {id:r.id,title:mine?'我':'Alex',mine,text:r.content||'［无文字］',day:i&&chosen[i-1].day===r.day?'':date,
              platform:r.platform==='QQ'?'QQ':'微信',meta:details,media:r.attachment?r.kind==='voice'?'播放录音':'查看图片':'',
              highlight:q,anchor:r.id===around};
          });
          return ok(id,{rows,older:!!rows.length&&(!!page.older||(!after&&!around&&page.rows.length>30)),
            newer:!!rows.length&&(!!page.newer||!!after&&page.rows.length>30)});
        }
        case 'attachment':{
          if(!Number.isSafeInteger(args.id)||args.id<=0)return reject(id,'invalid');
          const {file}=await read('manage',{op:'attachment',id:args.id});
          if(!/^data:(image\/(jpeg|png|webp)|audio\/(wav|mpeg|mp4|ogg));base64,/.test(file))return reject(id,'invalid');
          return ok(id,{file});
        }
        case 'profile':
        case 'saveProfile':{
          if(request.op==='saveProfile'){
            if(!profile||!only(args,['fields','revision'])||!only(args.fields,keys)||keys.some(k=>typeof args.fields[k]!=='string')||
               args.revision!==profile.revision)return reject(id,'conflict');
            const fields=Object.fromEntries(keys.map(k=>[k,args.fields[k].replace(/\r\n?/g,'\n')]));
            const saved=await read('save',{revision:profile.revision,fields,shareQQ:!!profile.shareQQ});
            if(saved.revoked){session=null;profile=null;return reject(id,'locked')}
            profile=saved;
          }else profile=await read('read',{});
          return ok(id,{revision:profile.revision,rows:keys.map((key,i)=>({title:labels[i],text:profile.fields[key]||''}))});
        }
        case 'setting':{
          if(!only(args,['key','value'])||!settings.includes(args.key)||typeof args.value!=='boolean'||
             args.key==='memory'&&!args.value)return reject(id,'invalid');
          const state=await read('manage',{op:'summary'});
          const current=summaryRows(state).find(r=>r.key===args.key);
          if(!current.action||current.on===args.value)return reject(id,'conflict');
          if(args.key==='enabled'&&!state.settings.initialized)return reject(id,'conflict');
          await read('manage',{op:'setting',key:args.key,value:args.value});
          return ok(id,{});
        }
        case 'enableArchive':{
          if(args.importRecent!==true||!only(args,['importRecent']))return reject(id,'invalid');
          const state=await read('manage',{op:'summary'});
          if(state.settings.initialized||state.memoryOff)return reject(id,'conflict');
          await read('manage',{op:'enable'});
          return ok(id,{});
        }
        case 'note':{
          if(!only(args,['id','old','text'])||typeof args.text!=='string'||args.text.length>80||
            !Number.isSafeInteger(args.id)||args.id<0)return reject(id,'invalid');
          await read('manage',{op:'note',id:args.id,old:args.old,text:args.text});
          return ok(id,{});
        }
        case 'preview':{
          confirmation=null;
          if(!only(args,['target','id','linked'])||!['note','message'].includes(args.target)||
             !Number.isSafeInteger(args.id)||args.id<=0||typeof args.linked!=='boolean')return reject(id,'invalid');
          const p=await read('manage',{op:'preview',...args});
          if(!p.signature)return reject(id,'invalid');
          const revision=crypto.randomUUID();
          confirmation={args,signature:p.signature,revision,until:Date.now()+60000};
          return ok(id,{revision,archive:p.archived,notes:p.notes.length,recent:p.recent,speech:p.speaking});
        }
        case 'remove':{
          const prior=confirmation;confirmation=null;
          if(!prior||prior.until<Date.now()||prior.revision!==args.revision)return reject(id,'conflict');
          await read('manage',{op:'remove',...prior.args,signature:prior.signature});
          return ok(id,{});
        }
        case 'memory':
        case 'settings':{
          const s=await read('manage',{op:'summary'});
          if(request.op==='settings')return ok(id,{rows:summaryRows(s),payload:{companion:s.companion,speaking:s.speaking}});
          if(!only(args,['q','offset'])||typeof (args.q??'')!=='string'||!Number.isSafeInteger(args.offset??0)||(args.offset??0)<0)return reject(id,'invalid');
          const offset=args.offset??0;
          const filtered=s.notes.slice().reverse().filter(n=>n.quote.toLowerCase().includes((args.q||'').toLowerCase()));
          const rows=filtered.slice(offset,offset+20).map(n=>({id:n.id,title:n.kind==='manual'?'手动记录':n.origin==='QQ'?'QQ':'微信',text:n.quote.slice(0,480),
            action:n.former||s.memoryOff?'':'编辑',meta:n.date||''}));
          return ok(id,{rows,older:filtered.length>offset+20,newer:offset>0});
        }
        case 'backup':{
          const {current}=await read('manage',{op:'spaces'});
          return ok(id,{rows:[['聊天存档',current.counts.chats],['近期对话',current.counts.recent],['长期记忆',current.counts.notes],
            ['生词',current.counts.words],['口语记录',current.counts.speech],['附件',current.counts.files]].map(([title,n])=>({title,text:String(n)}))});
        }
        case 'logout':
          await read('logout',remote?{}:{devices:true});session=null;profile=null;
          return ok(id,{revoked:true});
        default:return reject(id,'unsupported');
      }
    }catch(e){return reject(id,!session?'locked':e.reason||({409:'conflict',400:'invalid',403:'forbidden',413:'oversize',422:'disabled'})[e.status]||'unavailable')}
  };
}
