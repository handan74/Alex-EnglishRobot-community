// Only opaque local account references enter the form. Tokens stay in Node.
const planAction=(op,data={})=>api("chatgpt",{op,...data});
function accountPanel(prefix){
  const trial=prefix==="trial",root=$(prefix+"Plan"),fields=$(prefix+"API");
  root.append($("planTemplate").content.cloneNode(true));
  const el=name=>root.querySelector("."+name);
  const limits=el("planLimits");
  limits.id=prefix+"Limits";
  el("byPlan").setAttribute("aria-describedby",limits.id);
  el("beginLogin").setAttribute("aria-describedby",limits.id);
  const status=el("planStatus"),accounts=el("planAccount"),models=el("planModel");
  const begin=el("beginLogin"),cancel=el("cancelPlan"),logout=el("logoutPlan");
  const search=el("planSearch");
  search.id=prefix+"PlanSearch";
  el("catalogRow").htmlFor=search.id;
  el("modelTools").append($("modelTools").content.querySelector(".combo").cloneNode(true));
  const picker=modelPicker(root,search,models,
    ()=>Array.from(models.options,o=>({name:o.text,slug:o.value})),
    ()=>search.disabled,slug=>{models.value=slug;models.onchange()},true);
  const required=[...fields.querySelectorAll("[required]")];
  let enabled=false,users=[],epoch=0,pending,checking=false;
  const current=()=>users.find(u=>u.id===accounts.value);
  function sync(){
    const locked=(trial?busy:working)||checking;
    for(const b of root.querySelectorAll("button,select"))b.disabled=locked;
    search.disabled=locked||!models.value;
    picker.expand.hidden=models.options.length<2;
    el("probePlan").disabled=locked||!models.value;
    cancel.disabled=false;
    if(enabled&&(trial||!$("provider").hidden)){
      $(trial?"go":"bind").disabled=locked||!models.value||!!pending;
    }
  }
  function cancelAttempt(){
    epoch++;
    checking=false;
    if(pending)planAction("cancel",{attempt:pending}).catch(()=>{});
    pending=null;cancel.hidden=true;
  }
  function show(use,preferred){
    cancelAttempt();
    enabled=use&&!root.hidden;
    for(const input of required)input.required=!enabled;
    fields.hidden=enabled;
    el("planBody").hidden=!enabled;
    el("byPlan").setAttribute("aria-pressed",String(enabled));
    el("byKey").setAttribute("aria-pressed",String(!enabled));
    notice(trial?$("error"):feedback,"");
    if(!trial)$("mediaOptions").hidden=enabled||(!$("switchModel").checked&&!!state.plan);
    if(enabled){
      $(trial?"key":"accessKey").value="";
      $(trial?"agree":"accept").checked=false;
      (trial?trialTools:providerTools).reset();
      load(preferred);
    }else (trial?trialTools:providerTools).sync();
    sync();
  }
  function selected(){
    if(!enabled)return null;
    const u=current();
    if(!u?.enabled||u.limited||!models.value||pending||checking)throw Error("请先完成 ChatGPT 授权并选择可用模型。");
    return {kind:"chatgpt",account:u.id,model:models.value};
  }
  async function load(preferred,justSigned=false){
    const turn=++epoch;
    checking=true;
    const last=accounts.value===preferred?models.value:"";
    models.replaceChildren();picker.close();
    begin.hidden=true;logout.hidden=true;el("retryPlan").hidden=true;
    el("planConnected").hidden=true;el("accountRow").hidden=true;
    notice(status,"正在检查授权…",true);sync();
    try{
      const data=await planAction("accounts");
      if(turn!==epoch)return;
      users=data.users;
      const target=preferred??(trial?null:state.plan)??users.find(u=>u.enabled)?.id??users[0]?.id??"";
      accounts.replaceChildren(...users.map(u=>new Option(u.label+(u.id===state.plan?" · 机器人使用中":u.signed?"":" · 已退出"),u.id)),new Option("添加其他账号或工作区",""));
      accounts.value=users.some(u=>u.id===target)?target:"";
      el("accountRow").hidden=!users.length;
      const u=current();
      logout.hidden=!u?.signed;
      el("planStorage").textContent=u?.saved||(!trial&&state.persist)?
        "常驻模式会将账号凭据存入当前系统用户的受限文件，未加密。":
        "运行 Alex 的设备保存设备标识和注册映射。登录凭据默认只在内存中，选择常驻运行时才会保存到受限文件，未加密。";
      notice(status,"");
      if(!u?.enabled){
        begin.hidden=false;
        if(u?.signed)notice(status,messages.planScope);
        return;
      }
      if(!data.welcome&&justSigned&&!$("planWelcome").open){
        $("planWelcome").showModal();
        planAction("welcome").catch(()=>{});
      }
      if(u.limited){el("retryPlan").hidden=false;notice(status,messages.planLimit);return}
      el("planConnected").hidden=false;
      notice(status,"正在获取 ChatGPT 模型…",true);
      const response=await planAction("models",{account:u.id});
      if(turn!==epoch)return;
      models.replaceChildren(...response.models.map(m=>new Option(m.name,m.slug)));
      const prior=trialAccount.choice();
      const desired=last||(!trial&&u.id===prior?.account?prior.model:u.id===state.plan?state.model:null);
      if(response.models.some(m=>m.slug===desired))models.value=desired;
      picker.close();
      notice(status,models.value?"正在使用 ChatGPT 套餐":"此账号未返回可用模型。",!!models.value);
    }catch(e){if(epoch===turn){notice(status,e.message);begin.hidden=false}}
    finally{if(epoch===turn){checking=false;sync()}}
  }
  begin.onclick=async()=>{
    const popup=window.open("about:blank","_blank");
    if(!popup){notice(status,"请允许此页面打开登录窗口后重试。");return}
    popup.document.title="Alex · ChatGPT";
    popup.document.body.textContent="正在检查 OpenAI 登录服务，请稍候…";
    popup.opener=null;
    const turn=++epoch;
    checking=true;sync();
    try{
      const result=await planAction("begin",{account:accounts.value});
      if(turn!==epoch||popup.closed){popup.close();await planAction("cancel",{attempt:result.attempt});return}
      pending=result.attempt;
      popup.location.replace(result.url);
      begin.hidden=true;cancel.hidden=false;
      notice(status,"请在 OpenAI 页面完成登录和套餐授权。",true);
      while(turn===epoch){
        await new Promise(done=>setTimeout(done,1000));
        if(turn!==epoch)return;
        const r=await planAction("poll",{attempt:pending});
        if(turn!==epoch)return;
        if(r.phase==="done"){
          popup.close();pending=null;cancel.hidden=true;
          await load(r.account,true);return;
        }
      }
    }catch(e){
      if(turn===epoch){popup.close();notice(status,e.message);begin.hidden=false;status.scrollIntoView({block:"nearest"})}
    }finally{
      if(turn===epoch){pending=null;checking=false;cancel.hidden=true;sync()}
    }
  };
  cancel.onclick=()=>{cancelAttempt();load(accounts.value)};
  accounts.onchange=()=>{models.replaceChildren();load(accounts.value)};
  models.onchange=()=>notice(status,"正在使用 ChatGPT 套餐",true);
  el("reloadPlan").onclick=()=>load(accounts.value);
  el("retryPlan").onclick=async()=>{
    try{await planAction("retry",{account:accounts.value});await load(accounts.value)}
    catch(e){notice(status,e.message)}
  };
  logout.onclick=async()=>{
    const account=accounts.value;
    if(account===state.plan&&!confirm("退出后，当前机器人的 ChatGPT 请求会停止。微信和 QQ 绑定会保留。继续吗？"))return;
    checking=true;sync();
    try{
      const {revoked}=await planAction("logout",{account});
      await load(account);
      if(!trial&&$("trialAPI").hidden&&!connected)trialAccount.show(true);
      refresh().catch(showError);
      notice(status,revoked?"已退出此账号。":"已清除本机凭据。远程撤销未确认，请在 ChatGPT 设置中断开授权。",revoked);
    }catch(e){notice(status,e.message)}
    finally{checking=false;sync()}
  };
  el("probePlan").onclick=async()=>{
    const turn=epoch;
    try{
      const credentials=selected();
      checking=true;sync();notice(status,"正在等待 ChatGPT 回复…",true);
      const {elapsedMs}=await api("probe",{consent:true,credentials});
      if(turn===epoch)notice(status,"连接成功 · 完整回复用时 "+elapsedMs+" ms",true);
    }catch(e){
      if(turn===epoch){
        notice(status,e.message);
        if(e.message===messages.planLimit)await load(accounts.value);
        if([messages.planAuth,messages.planExpired].includes(e.message))begin.hidden=false;
      }
    }finally{if(turn===epoch){checking=false;sync()}}
  };
  el("byKey").onclick=()=>show(false);
  el("byPlan").onclick=()=>show(true);
  return {selected,show,sync,reset(){cancelAttempt();enabled=false;for(const input of required)input.required=true},
    choice(){return enabled?{account:accounts.value,model:models.value}:null},
    configure(cloud,active){
      root.hidden=cloud;
      show(!cloud&&active,state.plan||trialAccount.choice()?.account);
    }};
}
const trialAccount=accountPanel("trial"),setupAccount=accountPanel("setup");
$("currentPlanLimits").append($("planTemplate").content.querySelector(".planLimits").cloneNode(true));
$("planWelcome").querySelector("button").onclick=()=>$("planWelcome").close();
function planStatus(current){
  const line=$("planRuntime"),u=current.planState;
  line.hidden=!current.plan;
  if(!current.plan)return;
  const usage=document.createElement("a");
  usage.href="https://chatgpt.com/settings/usage";usage.target="_blank";usage.rel="noreferrer";usage.textContent="管理用量";
  line.replaceChildren((u?.label||"ChatGPT")+" · "+(!u?.enabled?"请在运行设置重新授权":u.limited?"已达用量上限，请在运行设置恢复":"正在使用 ChatGPT 套餐")+" · ",usage);
}
