import { backupCodecSource } from "./backup-codec.js";

export function backupPage(){
  return "const backupFile=("+backupCodecSource+")();\n"+String.raw`
const spaceName=id=>id==="original"?"原空间":"恢复空间 · "+id.slice(0,6);
const backupTime=t=>new Date(t).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
const backToBackup=()=>button("返回备份",()=>backups());
const totals=c=>"聊天 "+c.chats+" 条 · 近期 "+c.recent+" 条 · 笔记 "+c.notes+" 条\n生词 "+c.words+" 个 · 口语 "+c.speech+" 条 · 附件 "+c.files+" 个";
function passwordField(hint,creating=false){
 const field=node("input");field.type="password";field.autocomplete=creating?"new-password":"off";
 field.placeholder=hint;field.setAttribute("aria-label",hint);field.maxLength=256;
 return field;
}
function compareSpace(now,target){
 const table=node("table",undefined,"backup-table");
 const row=(...cells)=>{
   const tr=node("tr");
   for(const cell of cells)tr.append(node("td",String(cell)));
   table.append(tr);
 };
 row("数据","当前","目标");
 row("资料项",now.profile,target.profile);
 for(const [key,name] of Object.entries({chats:"存档",recent:"近期聊天",notes:"长期笔记",words:"生词",speech:"口语成长",files:"已存附件"}))
   row(name,now.counts[key],target.counts[key]);
 for(const [name,read] of [["记忆",s=>!s.memoryOff],["自动学习",s=>!s.learningOff],["新增存档",s=>s.settings.enabled],
    ["原图存档",s=>s.settings.images],["音频存档",s=>s.settings.audio],["旧记录检索",s=>s.settings.recall],
    ["生词练习",s=>!s.paused],["口语记录",s=>!!s.companion&&!s.settings.speakingPaused],["主动陪伴",s=>s.companion?.enabled]])
    row(name,read(now)?"开":"关",read(target)?"开":"关");
 if(now.companion&&target.companion)for(const [k,label] of Object.entries({WeChat:"微信陪伴",QQ:"QQ 陪伴",follow:"跟进近况",news:"公开资讯",
    tech:"科技",games:"游戏",markets:"市场",cars:"汽车",travel:"旅行与户外",photo:"摄影",science:"科学与太空",
    culture:"文化与艺术",music:"音乐",film:"影视与动漫",food:"美食与烘焙",sports:"体育与健身",explore:"探索兴趣",adaptive:"兴趣适配",smart:"主动思考"}))
   row(label,(now.companion[k]??now.companion.more)?"开":"关",(target.companion[k]??target.companion.more)?"开":"关");
 if(now.companion||target.companion)row("公开搜索主题",(now.companion?.custom||[]).length,(target.companion?.custom||[]).length);
 for(const side of Object.keys(now.channels)){
   if(data.qqOnly&&side==="WeChat")continue;
   const label=side==="QQ"?"QQ":"微信";
   const voice=s=>({manual:"按要求",replies:"回语音",auto:"自然选择"})[s.channels[side].speech];
   row(label+"语音",voice(now),voice(target));
   if(side==="QQ")row("QQ 朗读格式",now.channels.QQ.native?"气泡":"文件",target.channels.QQ.native?"气泡":"文件");
   for(const [k,title] of [["voice","听音"],["vision","看图"],["stickers","表情"]])
     row(label+title,now.channels[side][k]?"开":"关",target.channels[side][k]?"开":"关");
   for(const [key,title] of [["morning","早安"],["evening","晚安"]]){
     const slot=s=>s.channels[side][key]?s.channels[side][key+"Time"]:"关";
     row(label+title,slot(now),slot(target));
   }
 }
 return table;
}
async function backups(message=""){
 if(desktop&&message)invalidate();
 const request={op:"spaces"};
 const {current,space,spaces,owner}=await (desktop?readOnce(request,"manage",20000):api(request));
 if(desktop&&(closed||activePage!=="backup"))return;
 const items=[node("h3","当前使用 · "+spaceName(space)),node("p",totals(current.counts)),
   button("下载加密备份",()=>createBackup(current),"section-link"),
   button("从文件恢复",()=>openBackup(current,owner),"section-link"),
   node("small","仅手动下载。密码只在本机使用，忘记后无法找回。旧备份可能包含你后来删除的内容。")];
 if(message)items.unshift(node("p",message,"subtle"));
 items.push(node("h3","其他空间","group"));
 if(!spaces.length)items.push(node("p","还没有其他空间。恢复会新建独立空间，确认切换后 Alex 才会使用它。"));
 for(const target of spaces){
   items.push(button(spaceName(target.id)+" · "+backupTime(target.created),()=>reviewSpace(current,target),"section-link"),
     node("small",target.id==="original"?"已保留，可随时切回。":"备份时间为北京时间，切换后各空间独立保留。"));
 }
 items.push(node("small","每个空间独立保存，可能增加云端存储费用。清空聊天只影响当前空间。更改绑定或 QQ 共享前，建议先切回原空间。"));
 if(desktop){
   if(pop.open)pop.close();
   panes.backup.replaceChildren(...items);
 }else show("备份与恢复",items,[button("返回设置",()=>settings())]);
}
function reviewSpace(current,target){
 const actions=[backToBackup(),button("申请切换",()=>verified({op:"switchSpace",id:target.id},()=>{
    show("已切换空间",[node("p","原空间已保留。请在微信或 QQ 私聊发送以下指令，重新登录。"),commandCopy("/setting")],
     [button("退出",lock,"primary")]);
    pop.onclose=lock;
    el("closePopup").onclick=lock;
    document.querySelector("main").hidden=true;
 }),"primary")];
 if(target.id!=="original")actions.splice(1,0,button("删除此副本",()=>{
   show("永久删除恢复空间",[node("p",spaceName(target.id)+"\n"+totals(target.counts)),
    node("p","仅删除这个未使用的副本及其中新增的内容。此操作无法撤销。")],
    [backToBackup(),button("申请删除",()=>verified({op:"dropSpace",id:target.id},()=>backups("恢复副本已删除。")),"danger")]);
 },"danger"));
 show("切换到"+spaceName(target.id),[node("p","切换后，Alex 将使用目标空间的资料、记忆和设置。原空间不会被覆盖。两个空间后续的聊天不会自动合并。"),
  compareSpace(current,target),node("small","切换会结束本次网页登录。目标空间的自动语音、听音和主动陪伴可能产生费用。")],actions);
}
function createBackup(current){
 let attachments=false;
 const pass=passwordField("设置备份密码，至少 12 个字符",true),again=passwordField("再次输入备份密码",true);
 show("下载加密备份",[
  node("p","包括手填资料、近期聊天、长期笔记、聊天存档、生词和复习进度、口语成长及设置。近期聊天可能包含暂停存档时的对话。"),
  checkbox("包含已保存的图片和语音（"+current.counts.files+" 个）",false,v=>attachments=v),
  node("small","附件较多时建议使用电脑。备份期间请先暂停聊天。数据变化时需要重新开始。"),
  node("h3","在此设备加密","group"),pass,again,
  node("small","请单独保管密码，不要发给 Alex。备份不含平台登录凭证或模型密钥。")],
  [backToBackup(),button("申请备份",async()=>{
   if(!crypto.subtle||!window.isSecureContext){el("err").textContent="请在支持安全加密的系统浏览器中打开。";return}
   if(pass.value.trim().length<12||pass.value!==again.value){el("err").textContent="密码至少 12 个字符，两次输入需要一致。";return}
   const password=pass.value;
   pass.value=again.value="";
   await verified({op:"backup",attachments},async page=>{
    const status=node("p","正在本机加密…");
    show("正在备份",[status,node("small","关闭窗口会停止下载。")]);
    const write=await backupFile.writer(password);
    let n=0;
    while(!page.done){
      if(!status.isConnected||!pop.open)return;
      if(page.index!==n)throw 409;
      await write(page.part);
      status.textContent="正在加密第 "+(++n)+" 批数据…";
      page=await api({op:"backupNext",id:page.id,index:n});
    }
    const file=await write(null);
    if(!status.isConnected||!pop.open)return;
    const link=node("a","保存加密文件","backup-link");
    const url=URL.createObjectURL(file);
    link.href=url;link.download="Alex-"+new Date().toISOString().slice(0,10)+".alexbackup";
    setTimeout(()=>{URL.revokeObjectURL(url);if(link.isConnected)link.replaceWith(node("p","下载链接已过期，请重新备份。"))},300000);
    show("加密完成",[node("p","请在 5 分钟内保存到设备。可用「从文件恢复」在本机校验，预览后可直接退出。"),
      link,node("small","文件大小约 "+Math.max(1,Math.ceil(file.size/1024))+" KB")],[backToBackup()]);
   });
  },"primary")]);
}
function openBackup(current,owner){
 const picker=node("input"),pass=passwordField("输入备份密码");
 picker.type="file";picker.accept=".alexbackup,application/octet-stream";picker.setAttribute("aria-label","选择备份文件");
 const status=node("small","解密和校验都在本机完成。预览时不会上传文件。");
 show("从文件恢复",[picker,pass,status],[backToBackup(),button("在本机校验",async()=>{
   const file=picker.files[0];
   if(!file||!pass.value){el("err").textContent="请选择备份文件并输入密码。";return}
   let read,details;
   try{
     status.textContent="正在本机检查每一批数据…";
     read=await backupFile.reader(file,pass.value);
     pass.value="";
     details=await read();
   }catch{
     pass.value="";status.textContent="未上传任何内容。";
     el("err").textContent="无法解密或校验。请检查密码、文件是否完整以及备份版本。";return
   }
   if(!status.isConnected||!pop.open)return;
   const h=details.header;
   const extend=current.single && current.shared && h.shared===false;
   if(!(current.accepted?.some(x=>x.owner===h.owner&&x.shared===h.shared)??(h.owner===owner))||(!extend && h.shared!==current.shared)){
     el("err").textContent="备份账号或共享范围不匹配，请核对微信和 QQ 的绑定与授权。";return
   }
   const target={...h,profile:Object.keys(h.profile.fields).length};
   if(extend){
     target.channels={...h.channels,QQ:{...h.channels.WeChat,native:true}};
     target.companion??=current.companion;
     target.shared=true;
   }
   show("恢复预览",[node("p","校验通过 · "+backupTime(h.created)+"（北京时间）\n"+(h.attachments?"包含已存附件":"不含附件")),
     compareSpace(current,target),node("p","为保护隐私，恢复后需重新填写公开搜索主题。旧备份可能包含已删除的数据。验证后会把解密内容传回自己的 Worker，仅写入新的空白空间。切换还需要另行确认。")],
    [backToBackup(),button("申请恢复到新空间",()=>verified({op:"restore",...details},async({id})=>{
       const progress=node("p","正在写入新的空白空间…");
       show("正在恢复",[progress,node("small","当前使用的空间保持不变。")]);
       try{
         await read(async(part,index)=>{
           if(!progress.isConnected||!pop.open)throw 409;
           await api({id,index,part},"backup-part");
           progress.textContent="已写入 "+index+" / "+(details.length-1)+" 批数据。";
         });
         if(!progress.isConnected||!pop.open)throw 409;
         await api({op:"restoreFinish",id});
       }catch(e){
         await api({op:"restoreCancel",id}).catch(()=>{});
         throw e;
       }
       await backups("已恢复至新空间，尚未切换。请在下方查看并选择。");
    }),"primary")]);
 },"primary")]);
}
`;
}
