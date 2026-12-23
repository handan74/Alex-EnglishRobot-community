const $=id=>document.getElementById(id);
const token=document.currentScript.nonce;
const id=crypto.randomUUID();
let config,style,level,connected=false,busy=false,timer;
const notice=(el,msg,ok=false)=>{el.textContent=msg;el.classList.toggle("success",ok)};
const errors={401:"密钥未通过验证，请重新输入。",403:"当前服务拒绝访问，请检查接口和模型权限。",404:"接口或模型不存在，请核对版本路径与模型 ID。",429:"服务暂时限流或额度不足，请稍后再试。",410:"会话已过期，请重新连接。",409:"已有安装或自定义配置，已停止写入。"};
async function api(route,data={}){
  let res;
  try{res=await fetch("/"+route,{method:"POST",headers:{"Content-Type":"application/json","X-Preview":token,"X-Admin":sessionStorage.admin||""},body:JSON.stringify({id,...data})})}
  catch{throw Error(config?.remote?"与服务器的连接已中断，请检查 SSH 隧道和服务器进程。":"本机向导已关闭，请重新启动。")}
  const value=await res.json();
  if(!res.ok)throw Error(messages[value.reason]||errors[value.status]||errors[res.status]||"操作失败，请核对接口、密钥和模型，或重启本机向导。");
  return value;
}
function edited(){
  $("who").textContent=$("nick").value.trim()||"Alex";
  notice($("saved"),"");
}
function choose(v){
  level=v;
  [...$("levels").children].forEach(el=>el.setAttribute("aria-pressed",String(el.value===level)));
  edited();
}
function apply(values){
  $("nick").value=values.nickname||"Alex";
  style=values.style||config.styles[0][0];
  for(const item of document.querySelectorAll('[name="style"]'))item.checked=item.value===style;
  choose(values.level||config.levels[0][0]);
}
function selected(){
  const nickname=$("nick").value.trim();
  if(!/^[A-Za-z][A-Za-z'-]{0,19}$/.test(nickname)){
    $("nick").focus();
    throw Error("英文名须以字母开头，限 20 个字母、连字符或英文撇号。");
  }
  if(!config)throw Error("本机向导还未就绪。");
  return {nickname,style,level};
}
function disable(value){
  busy=value;
  for(const id of ["go","models","submit","key","base","model","agree","disconnect"])$(id).disabled=value;
  trialTools.sync();trialAccount.sync();
  for(const el of $("chips").children)el.disabled=value;
}
$("nick").oninput=edited;
$("restore").onclick=()=>{apply({});notice($("saved"),"已恢复默认选择。保存后才会更新安装配置。",true)};
$("save").onclick=async()=>{
  try{
    const choice=selected();
    if(state.active)return configure("update");
    $("save").disabled=true;
    await api("save",{choice});
    notice($("saved"),"已保存到 .alex-local/settings.json，未写入密钥。",true);
  }catch(e){notice($("saved"),e.message)}
  finally{$("save").disabled=!!config?.locked}
};
function endpoint(){
  try{
    const u=new URL($("base").value.trim());
    if(u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&!u.search)return u;
  }catch{}
}
const trialTools=modelTools("base","key","agree","model","models","target",credentials,$("error"),"go");
let keyExpiry;
$("key").addEventListener("input",()=>{
  clearTimeout(keyExpiry);
  keyExpiry=setTimeout(()=>{$("key").value="";$("agree").checked=false;trialTools.reset()},30*60000);
});
function credentials(){
  const plan=trialAccount.selected();if(plan)return plan;
  const u=endpoint();
  if(!u)throw Error("请输入可信的 HTTPS 接口地址，去掉用户名、密码、查询和锚点。");
  if(!$("key").value.trim())throw Error("请先输入 API Key。");
  if(!$("agree").checked)throw Error("请先核对服务商地址并勾选授权。");
  return {base:u.href,key:$("key").value.trim(),model:$("model").value.trim()};
}
function bubble(data,mine=false){
  const el=document.createElement("div");
  el.className=mine?"line mine":"line";
  if(data.image){
    const img=new Image();img.alt="聊天卡片";img.src=data.image;
    img.onload=()=>{$("feed").scrollTop=$("feed").scrollHeight};el.append(img);
  }else el.textContent=data.text;
  $("feed").append(el);
  $("feed").scrollTop=$("feed").scrollHeight;
}
function display(on){
  connected=on;
  if(!on&&!$("trialUsage").hidden)trialAccount.show(true,trialAccount.choice()?.account);
  $("setup").hidden=on;$("chat").hidden=!on;
  clearTimeout(keyExpiry);
  $("key").value=$("line").value="";
  $("agree").checked=false;trialTools.reset();
  $("feed").replaceChildren();
  notice($("chatError"),"");notice($("error"),"");
  clearTimeout(timer);
  if(on)touch();
}
function touch(){clearTimeout(timer);timer=setTimeout(()=>disconnect("闲置时间已达 30 分钟，请重新连接。"),30*60000)}
async function disconnect(reason){
  display(false);
  notice($("error"),reason||"已断开，聊天记录已清空。",true);
  try{await api("reset")}catch(e){notice($("error"),e.message)}
}
$("disconnect").onclick=()=>disconnect();
window.addEventListener("pagehide",()=>{
  $("key").value="";
  if(connected||busy)fetch("/reset",{method:"POST",headers:{"Content-Type":"application/json","X-Preview":token,"X-Admin":sessionStorage.admin||""},body:JSON.stringify({id}),keepalive:true}).catch(()=>{});
  display(false);
});
$("form").onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  try{
    const data=credentials(),choice=selected();
    if(!data.model)throw Error("请先选择或输入模型 ID。");
    disable(true);
    notice($("error"),"正在用 Hi 测试所选模型…",true);
    const {greeting}=await api("connect",{credentials:data,choice});
    $("trialUsage").hidden=data.kind!=="chatgpt";
    display(true);
    $("connected").textContent=data.model;
    bubble({text:"Hi"},true);bubble({text:greeting});
    $("line").focus();
  }catch(e){notice($("error"),e.message)}
  finally{disable(false)}
};
async function send(text){
  if(!text||busy||!connected)return;
  try{
    const choice=selected();
    touch();disable(true);
    $("line").value="";
    bubble({text},true);
    notice($("chatError"),"正在回复…",true);
    const {replies}=await api("message",{choice,text});
    for(const item of replies)bubble(item);
    notice($("chatError"),"");
  }catch(e){notice($("chatError"),e.message)}
  finally{disable(false);$("line").focus()}
}
$("talk").onsubmit=e=>{e.preventDefault();send($("line").value.trim())};
for(const el of $("chips").children)el.onclick=()=>send(el.textContent);
async function init(){
  const [ticket,persona]=location.hash.slice(1).split(".");
  history.replaceState(null,"","/");
  let pairedChannel;
  if(ticket){
    const login=await api("authorize",{ticket});
    sessionStorage.admin=login.admin;
    pairedChannel=login.pairedChannel;
    sessionStorage.removeItem("privateToken");
  }
  config=await api("init");
  if(config.remote&&pairedChannel==="manage")config.manageServer=true;
  if(config.remote&&pairedChannel==="update"){
    config.updateLink=true;
    pairedChannel=null;
  }
  if(config.remote&&["wechat","qq"].includes(pairedChannel)){
    config.pairedChannel=pairedChannel;
    if(!config.saved?.nickname&&!config.locked&&persona){
      try{
        const next=JSON.parse(decodeURIComponent(persona));
        if(typeof next.nickname==="string"&&/^[A-Za-z][A-Za-z'-]{0,19}$/.test(next.nickname)&&
          config.styles.some(([v])=>v===next.style)&&config.levels.some(([v])=>v===next.level))
          config.draft=next;
      }catch{}
    }
  }
  for(const [v,title,desc] of config.styles){
    const wrap=document.createElement("label"),radio=document.createElement("input"),span=document.createElement("span");
    wrap.className="tone";radio.type="radio";radio.name="style";radio.value=v;
    radio.onchange=()=>{style=v;edited()};
    const a=document.createElement("strong"),b=document.createElement("small");
    a.textContent=title;b.textContent=desc;
    span.append(a,b);wrap.append(radio,span);$("looks").append(wrap);
  }
  for(const [v,label] of config.levels){
    const btn=document.createElement("button");
    btn.value=v;btn.textContent=label;btn.onclick=()=>choose(v);
    $("levels").append(btn);
  }
  apply(config.draft||config.saved||{});
  if(config.locked){$("save").disabled=true;notice($("saved"),"检测到已有部署或高级设置。可以试聊，已禁止覆盖配置。")}
  else if(config.saved?.nickname)notice($("saved"),"已载入本地安装配置。",true);
}


// The trial and installation forms keep independent credentials, choices and probe results.
function modelPicker(root,input,list,getItems,isBusy,change,restricted=false){
  const part=cls=>root.querySelector("."+cls);
  const combo=part("combo"),expand=part("expand"),results=part("results"),choices=part("choices");
  part("modelLine").prepend(input);
  input.spellcheck=false;
  choices.id=input.id+"Options";
  input.setAttribute("role","combobox");
  input.setAttribute("aria-autocomplete","list");
  input.setAttribute("aria-controls",choices.id);
  input.setAttribute("aria-expanded","false");
  let cursor=-1;
  function close(){
    if(restricted)input.value=list.selectedOptions[0]?.text||"";
    results.hidden=true;
    input.setAttribute("aria-expanded","false");
    input.removeAttribute("aria-activedescendant");
    expand.setAttribute("aria-label","展开模型列表");
    cursor=-1;
  }
  function highlight(i){
    choices.children[cursor]?.classList.remove("active");
    cursor=i;
    const row=choices.children[i];
    if(!row){input.removeAttribute("aria-activedescendant");return}
    row.classList.add("active");
    input.setAttribute("aria-activedescendant",row.id);
    row.scrollIntoView({block:"nearest"});
  }
  function chooseModel(row){
    if(isBusy())return;
    input.value=row.textContent;
    change(row.dataset.model);
    close();
    input.focus({preventScroll:true});
  }
  function openList(search=""){
    const items=getItems();
    if(!items.length||isBusy())return;
    const matches=items.filter(({name,slug})=>[name,slug].some(x=>x.toLowerCase().includes(search.toLowerCase())));
    part("count").textContent=matches.length?matches.length+" 个候选模型 · 输入关键词筛选":restricted?"没有匹配的可用模型":"未找到匹配项，可直接使用输入的模型 ID";
    choices.replaceChildren(...matches.map(({name,slug},i)=>{
      const row=document.createElement("div");
      row.id=choices.id+"-"+i;
      row.setAttribute("role","option");
      row.dataset.model=slug;
      row.setAttribute("aria-selected",String((restricted?list:input).value===slug));
      row.textContent=name;
      row.onmousedown=e=>e.preventDefault();
      row.onclick=()=>chooseModel(row);
      return row;
    }));
    results.hidden=false;
    input.setAttribute("aria-expanded","true");
    expand.setAttribute("aria-label","收起模型列表");
    choices.scrollTop=0;
    combo.scrollIntoView({block:"nearest"});
    highlight(matches.findIndex(m=>m.slug===(restricted?list:input).value));
  }
  expand.onclick=()=>{
    input.focus({preventScroll:true});
    if(results.hidden){openList();if(restricted)input.select()}else close();
  };
  input.onclick=()=>{if(results.hidden){openList();if(restricted)input.select()}};
  input.oninput=()=>{if(!restricted)change();openList(input.value.trim());if(restricted&&choices.children.length)highlight(0)};
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Tab"){close();return}
    if(e.key==="Escape"&&!results.hidden){e.preventDefault();e.stopPropagation();close();return}
    if(e.key==="Enter"&&!results.hidden){
      e.preventDefault();
      if(cursor>=0)chooseModel(choices.children[cursor]);else close();
      return;
    }
    if(!["ArrowDown","ArrowUp"].includes(e.key))return;
    e.preventDefault();
    if(results.hidden)openList();
    const size=choices.children.length;
    if(size)highlight(e.key==="ArrowDown"?(cursor+1)%size:cursor<=0?size-1:cursor-1);
  };
  // Wait for click so collapsing the inline results cannot move the pressed control before pointerup.
  document.addEventListener("click",e=>{if(!combo.contains(e.target)&&e.target!==list)close()});
  return {close,openList,expand,choices};
}
function modelTools(baseId,keyId,consentId,inputId,listId,domainId,read,feedback,submitId){
  const base=$(baseId),key=$(keyId),consent=$(consentId),input=$(inputId),list=$(listId);
  const root=$("modelTools").content.firstElementChild.cloneNode(true);
  const part=cls=>root.querySelector("."+cls);
  const manage=part("manage"),panel=part("toolsPanel"),test=part("probe"),result=part("probeResult");
  const submit=$(submitId);
  input.after(root);
  panel.id=inputId+"Settings";
  manage.setAttribute("aria-controls",panel.id);
  let names=[],epoch=0,running=false;
  const {close,openList,expand,choices}=modelPicker(root,input,list,()=>names.map(name=>({name,slug:name})),()=>running||input.disabled,invalidate);
  function sync(){
    const locked=baseId==="base"?busy:working;
    list.disabled=locked||running||!consent.checked;
    test.disabled=locked||running||!consent.checked;
    submit.disabled=locked||running;
    expand.disabled=locked||running;
    for(const button of root.querySelectorAll("[data-base],.manage"))button.disabled=locked||running;
  }
  function invalidate(){
    epoch++;
    notice(result,"");
    notice(feedback,"");
  }
  function reset(){
    invalidate();close();
    names=[];
    choices.replaceChildren();
    expand.hidden=true;
    panel.hidden=true;
    manage.setAttribute("aria-expanded","false");
    sync();
  }
  function changeBase(){
    let target;
    try{
      const u=new URL(base.value.trim());
      if(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash)target=u.origin;
    }catch{}
    $(domainId).textContent=target||"所填服务商";
    input.value=key.value="";
    consent.checked=false;
    reset();
  }
  base.oninput=changeBase;
  key.oninput=reset;
  consent.onchange=()=>{invalidate();sync()};
  manage.onclick=()=>{
    panel.hidden=!panel.hidden;
    manage.setAttribute("aria-expanded",String(!panel.hidden));
    if(!panel.hidden)panel.scrollIntoView({block:"nearest"});
  };
  for(const button of panel.querySelectorAll("[data-base]"))button.onclick=()=>{
    const next=button.dataset.base;
    if(!next||base.value!==next){base.value=next;changeBase()}
    (next?key:base).focus();
  };
  async function request(probe){
    if(running)return;
    const current=++epoch;
    notice(feedback,"");close();
    try{
      const credentials=read();
      const listOnly=!credentials.model;
      running=true;sync();
      notice(result,probe&&!listOnly?"正在等待模型回复…":"正在获取模型列表…",true);
      const response=await api(probe?"probe":"models",{credentials,consent:true});
      if(epoch!==current)return;
      if(probe){
        notice(result,response.list?"列表可用 · "+response.elapsedMs+" ms，选择模型后可测试回复。":"连接成功 · 完整回复用时 "+response.elapsedMs+" ms",true);
        result.scrollIntoView({block:"nearest"});
      }else{
        names=response.names;
        expand.hidden=!names.length;
        if(names.length===1&&!input.value)input.value=names[0];
        notice(result,names.length?"":"服务商未提供候选列表，请手动输入模型 ID。",true);
        running=false;
        input.focus({preventScroll:true});input.select();openList();
      }
    }catch(e){if(epoch===current){notice(result,e.message);result.scrollIntoView({block:"nearest"})}}
    finally{running=false;sync()}
  }
  list.onclick=()=>request(false);
  test.onclick=()=>request(true);
  test.disabled=true;
  return {reset,changeBase,sync};
}
