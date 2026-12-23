const messages={
  lifeChanged:"确认已过期或当前机器人已变化。请返回并重新预览。",
  lifeNetwork:"无法核对云端。请先检查网络、部署工具和登录权限，保留管理记录后重试。",
  lifeUncertain:"远端操作结果未确认。请在 Cloudflare 核对实际状态，管理记录已保留。若已删除，只移除本机记录即可。",
  lifeRemoteDone:"云端已确认删除，本机仍有配置未清理。请解除文件占用后单独移除管理记录。",
  lifeStorage:"无法独占或安全核对存储。请先关闭其他使用此机器人的进程，检查文件和权限，再重试。",
  lifePartial:"清理未完成，机器人可能已停收，部分文件可能已移除。请检查存储权限，重新预览剩余内容。",
  protectedBot:"已保护原部署或缺少本机安装凭据。只能移除管理记录，无法删除云端。",
  sharedBot:"发现域名、路由或共享引用，或无法确认它们为空。已阻止删除，保留云端部署。",
  oldBot:"当前云端版本尚不支持停用。请先升级机器人，再回来核对。",
  botLabel:"请输入 1 至 32 个字符的管理名称，不能包含控制字符。",
  otherRunning:"另一台机器人仍在本机运行或保留临时绑定。请先切换过去处理，避免更新时中断收信或丢失数据。",
  deviceUpgrade:"请先更新云端机器人，再确认这台设备。",
  settingsUnavailable:"暂时无法连接设置服务。请核对网络、Cloudflare 登录状态和机器人版本。",
  noSettings:"云端未启用私人网页。请先在部署中配置 HTTPS 地址。",
  discovery:"未能完整核对云端部署。请检查账户、Worker 读取权限和网络，再点「读取已登录账户」重试。没有创建或更改机器人。",
  checkFields:"请核对媒体模型和音色。@cf/ 开头的朗读或生图模型需要 Cloudflare 部署并启用 Workers AI。",
  checkBusy:"有一项实测正在运行，请等待结果后再试。",
  checkExpired:"本次自检已过期或配置已改变，请重新检查。",
  serverMismatch:"两端版本或更新包不一致，已停止。请确认版本、授权与发布附件。",
  serverLost:"无法核实服务器版本，请重新连接 SSH 后检查。",
  updateBusy:"请先等当前操作结束，再检查更新。",
  releaseMissing:"暂时没有可用的公开更新包。发布后可在这里重新检查。",
  releaseInvalid:"更新来源、签名或文件校验未通过，已停止更新。",
  releaseNetwork:"无法获取更新，请检查网络后重试。",
  releaseLimit:"GitHub 暂时限制了访问，请稍后重试。",
  releaseInstall:"无法准备新版，请检查 Node.js、npm 网络和剩余空间。旧版仍在运行。",
  releaseTemporary:"当前机器人只保存在内存中。为避免丢失临时绑定，请先完成备份，退出后再更新。",
  cloudSplit:"当前 Worker 正在分流或无法确认生产版本，已停止升级。",
  cloudChanged:"部署目标或版本有变化，请重新核对。不能降级或从稳定版切回测试版。",
  cloudVerify:"未能确认新版本已接管，请重新查询 Cloudflare 生产版本。请勿重复部署。",
  deviceExpired:"本次设备确认已失效，请重新申请。",
  wrongOwner:"账号或应用与原绑定不一致，原配置保持不变。",
  scanFailed:"QQ 扫码未完成。请检查 npm 和腾讯网络连接，重试或改为手填凭据。",
  incomplete:"发现未完成的部署，无法核实原账户、唯一安装标记或设置。已停止新建。请按指南核对 .alex-local 记录和远端 Worker。",
  domain:"请核对专用 HTTPS 域名并确认变更。",
  mediaFields:"请为每个独立服务填写 HTTPS 地址、独立密钥和模型，并勾选授权。",
  sshInput:"请输入服务器 IP 或域名、SSH 用户名和 1 到 65535 之间的端口。地址无需加协议或端口。",
  sshMissing:"未找到系统 OpenSSH 客户端。请检查系统的可选功能，或使用已建立的 SSH 隧道。",
  sshBusy:"本机 47821 端口已占用。若已连接到自己的服务器，请选择「使用已建立的 SSH 隧道」。",
  sshFailed:"SSH 未连接或已断开。请检查服务器地址、用户名和端口，再查看启动窗口里的登录提示。",
  sshTimeout:"等待连接超时。请检查 SSH 登录是否完成、服务器上的 Alex 是否已启动，以及服务器是否允许端口转发。",
  noTunnel:"连接失败。请确认服务器显示 Server ready，两端使用同一版本，且本机 SSH 隧道仍在运行，端口为 47821。",
  noTerminal:"服务器没有交互终端。请在可输入命令的服务器终端启动 Alex 后重试。",
  tooMany:"等待确认的请求过多，请稍后重试。请忽略陌生的授权请求。",
  linkExpired:"本次确认已失效，请重新检测连接并获取新码。",
  planBlocked:"OpenAI 登录服务拒绝了当前网络的请求（HTTP 403）。请检查运行 Alex 的设备网络及所在地区的服务可用性。",
  planAuth:"ChatGPT 身份验证失败，请重新登录并确认账号。",
  planDeclined:"登录或授权已取消。你也可以使用 API Key。",
  planExpired:"登录已失效，请用原账号重新授权。",
  planTimeout:"授权已过期或已被新的登录替代，请重试。",
  planScope:"尚未获得套餐权限，请重新授权或改用 API Key。",
  planNetwork:"暂时无法连接 OpenAI，请检查网络后重试。",
  planLimit:"已达 ChatGPT 套餐或应用上限。请在「管理用量」检查，额度恢复后再继续。",
  planRate:"请求过于频繁，请稍后重试。",
  planDenied:"当前账号、工作区或地区无法使用这项授权，请检查 ChatGPT 设置。",
  planModel:"请重新获取可用模型并选择。",
  planReply:"未收到完整的 ChatGPT 回复，请稍后重试。",
  planCapability:"当前套餐或模型不支持这项功能，请换用其他模型或 API Key。",
  planCloud:"Cloudflare 部署请使用 API Key。ChatGPT 登录可用于电脑和自建服务器。",
  probeConsent:"请先核对服务商并勾选授权。",
  probeFields:"请检查 HTTPS 接口地址、API Key 和模型 ID。",
  probeList:"未能读取模型列表。部分服务商不支持列表，请手填模型 ID 后测试回复。",
  listTimeout:"获取模型列表超过 12 秒，请检查网络或手填模型 ID 后测试回复。",
  probeTimeout:"等待回复超过 25 秒，请稍后重试或更换模型。",
  probeServer:"服务商暂时无法处理请求，请稍后重试。",
  probeNetwork:"连接失败，请检查网络、域名和 HTTPS 证书。",
  probeRejected:"服务商拒绝了请求，请检查模型 ID 和聊天接口兼容性。",
  probeResponse:"没有收到有效的文字回复，请确认模型支持 Chat Completions。",
  unpaired:"请先点击继续配对，完成 QQ 账号验证后再接入微信。",
  consent:"请确认将新平台接入同一个 Alex。",
  admin:"管理链接已过期或已使用。请在启动终端按回车，用新地址打开。",
  storage:"无法打开受限存储。请确认目录权限，关闭占用该配置的进程。",
  other:"该目录已有其他安装。请先恢复原连接，或使用独立解压目录。",
  saved:"检测到常驻设置，请先恢复连接。",missing:"未找到完整的常驻设置。",
  expired:"二维码已过期，请返回重新获取。",pin:"请核对微信显示的数字。",
  wx:"微信连接失败，请检查网络后重试。",qq:"QQ 验证失败，请检查 AppID、AppSecret 和网关权限。",
  fields:"请填写完整的平台凭据。",pair:"配对状态已改变，请刷新确认。",pending:"请等待消息发送完成或先切回原始空间。",
  changed:"安装状态已变化，请重新打开向导。",exists:"此平台已配置，请查看运行状态。",
  wrangler:"部署工具不可用，请返回后重新选择 Cloudflare Workers 检查并安装。",
  toolBusy:"部署工具正在准备中，完成后即可继续。",
  toolPackage:"安装包文件已变更或缺失。请将原版源码包解压到新目录后重试。",
  toolNpm:"找不到 npm，请用包含 npm 的 Node.js 24 安装程序修复后重新打开向导。",
  toolNetwork:"无法下载依赖，请检查网络和 npm 软件源连接后重试。",
  toolSpace:"磁盘空间不足，请腾出空间后重试。",
  toolAccess:"无法写入安装目录，请关闭占用文件的程序，并确认当前用户有写入权限。",
  toolVerify:"部署工具未通过运行检查，请重试。若仍失败，请在新目录解压原版安装包。",
  toolInstall:"安装未完成，请检查网络和目录权限后重试。",
  cloud:"操作未完成，请检查 Cloudflare 登录、权限和网络。部署中断时先到控制台确认结果。",
  confirm:"目标不匹配或已经配置，请核对 Worker 名称。",preferences:"请先在首页保存当前角色设置，已有高级配置请使用命令行升级。"
};
const control=(op,data={})=>api("control",{op,...data});
const box=$("details"),feedback=$("feedback");
const panels=["lifePanel","botPicker","picker","host","cloud","found","configure","scan","pairing","loginBox","successBox"];
const mediaKeys=["pdfModel","imageModel","speechModel","audioModel","visionModel","voice"];
let deployment,updateLink=false;
let state={},channel,action,job,cloudTarget,working=false,watch;
for(const code of box.querySelectorAll("code[data-copy]")){
  code.after(copyAction(code,code.dataset.copy));
}
let scanId,scanEpoch=0;
function clearQQ(){
  scanEpoch++;
  if(scanId)control("qqScanCancel").catch(()=>{});
  scanId=null;
  $("qqQR").hidden=$("qqScanView").hidden=true;
  $("qqQR").removeAttribute("src");
  $("manualQQ").hidden=false;
  $("qqScan").textContent="安装扫码组件并用 QQ 授权";
}
$("qqScan").onclick=async()=>{
  if(!$("qqScanView").hidden){control("qqScanCancel").catch(()=>{});clearQQ();return}
  clearQQ();
  const epoch=scanEpoch;
  $("manualQQ").hidden=true;
  $("qqScanView").hidden=false;
  $("qqScan").textContent="取消扫码，改为手填";
  $("qqScanHint").textContent="正在准备扫码组件…";
  try{
    let v=await control("qqScan",{consent:true});
    if(epoch!==scanEpoch)return;
    scanId=v.id;
    while(!v.ready&&epoch===scanEpoch){
      if(v.image){$("qqQR").src=v.image;$("qqQR").hidden=false}
      $("qqScanHint").textContent="请用手机 QQ 扫码，选择自己的机器人。";
      await new Promise(done=>setTimeout(done,1200));
      if(epoch!==scanEpoch)return;
      v=await control("qqScanPoll",{scanId});
    }
    if(epoch!==scanEpoch)return;
    $("qqQR").hidden=true;
    $("qqScanHint").textContent="扫码已确认。请核对设置，点击下方按钮完成网关验证。";
  }catch(e){if(epoch===scanEpoch){clearQQ();showError(e)}}
};
let approval,approvalTimer;
function clearApproval(){
  clearInterval(approvalTimer);
  if(approval)desktop("cancel",{request:approval}).catch(()=>{});
  approval=null;
  $("deviceChallenge").replaceChildren();
  $("deviceChallenge").hidden=true;
}
function clearSecrets(){
  resetCheckDecision();
  clearApproval();
  $("ticketLogin").open=false;
  $("sameSecret").value="";
  clearQQ();
  for(const name of ["secret","accessKey","ticket","pin","confirmTarget"])$(name).value="";
  $("serviceRows").replaceChildren();
  $("accept").checked=false;providerTools.reset();setupAccount.reset();
  $("pairCommand").replaceChildren();
  $("qrImage").removeAttribute("src");
}
function cancelScan(){
  if(job)control("cancel",{job}).catch(()=>{});
  job=null;
}
box.onclose=()=>{updateLink=false;endLink();stopToolWatch();cancelScan();clearSecrets();refresh().catch(showError)};
box.oncancel=e=>{if(working)e.preventDefault()};
$("close").onclick=()=>box.close();
function show(name,title,back){
  stopToolWatch();
  if(name!=="host")endLink();
  $("hostNext").hidden=name!=="host";
  $("back").textContent=name==="host"&&hostStep>0?"上一步":"返回";
  $("close").textContent=name==="successBox"?"完成":"关闭";
  if(!box.open)box.showModal();
  for(const view of panels)$(view).hidden=view!==name;
  $("routeTitle").textContent=title;
  $("back").hidden=!back;
  $("back").onclick=()=>{cancelScan();clearSecrets();back?.()};
  notice(feedback,"");
  $("routeTitle").focus();
  box.scrollTop=0;
}
function showError(e){notice(box.open?feedback:$("runtimeNote"),e.message)}
function task(button,fn){
  $(button).onclick=async()=>{
    if(working)return;
    working=true;
    const label=$(button).textContent;
    $(button).textContent="处理中…";
    for(const b of box.querySelectorAll("button"))b.disabled=true;
    $(button).disabled=true;
    notice(feedback,"");
    try{await fn()}
    catch(e){showError(e)}
    finally{
      working=false;
      for(const b of box.querySelectorAll("button"))b.disabled=false;
      $(button).disabled=false;
      providerTools.sync();setupAccount.sync();
      if($(button).textContent==="处理中…")$(button).textContent=label;
    }
  };
}
const localLogin="在日常管理中验证身份，即可调整问候、语音和记忆，查看聊天记录。";
const cloudLogin="先到「管理部署」设置私人网页的 HTTPS 地址，生效后回到日常管理。";
function openGuide(cloud=!!state.cloud){
  $("guideIntro").textContent="在首页接入微信或 QQ，绑定后就能像和朋友一样聊天。想让 Alex 做什么，直接用中文或英文告诉它。";
  const lines=$("guideLines");
  lines.replaceChildren();
  for(const [title,hint,cmd] of [
    ["机器人设置",localLogin],
    ["检查收发","如果没收到回复，发这条消息检查连接。看到英文状态说明平台收发正常。","/status"]
  ]){
    const line=document.createElement("div"),body=document.createElement("div");
    const label=document.createElement("strong"),note=document.createElement("small");
    line.className="guideLine";label.textContent=title;note.textContent=hint;
    body.append(label,note);line.append(body);if(cmd)line.append(commandCopy(cmd));lines.append(line);
  }
  $("guideFoot").textContent="在绑定的微信或 QQ 私聊中单独发送。登录凭证和链接只限本人使用，请勿转发。";
  $("guide").showModal();
  $("guideBody").scrollTop=0;
}
$("openGuide").onclick=()=>openGuide();
$("guideClose").onclick=()=>$("guide").close();
function nextSteps(target,cloud,ready){
  const title=document.createElement("strong"),hint=document.createElement("small");
  title.textContent="打开设置和聊天记录";
  hint.textContent=cloud&&!ready?cloudLogin:localLogin;
  const more=document.createElement("button");
  more.type="button";more.className="quiet";more.textContent="查看新手指南";
  more.onclick=()=>openGuide(cloud);
  target.replaceChildren(title,hint,more);
}
function success(text,platform="wechat",cloud=false,ready=false){
  clearSecrets();
  $("result").textContent=text;
  $("verifyIcon").src=$(platform).querySelector("img").src;
  $("verifyWhere").textContent="在"+(platform==="qq"?" QQ ":"微信")+"私聊中发给机器人";
  nextSteps($("successGuide"),cloud,ready);
  show("successBox","接入完成 · 验证收发");
}
function pairing(code,cloud=false){
  $("pairIcon").src=$("qq").querySelector("img").src;
  const target=$("pairCommand");
  if(code){
    const row=commandCopy("/pair "+code,"复制 QQ 配对指令");
    row.querySelector("code").id="pairCode";
    row.querySelector("button").id="copyPair";
    target.replaceChildren(row);
  }else target.textContent="配对码已过期";
  $("rotate").hidden=cloud;
  $("cloudPairCheck").hidden=!cloud;
  $("cloudPairGuide").hidden=!cloud;
  if(cloud)nextSteps($("cloudPairGuide"),true,!!deployment?.settings?.profileOrigin);
  $("until").textContent=cloud?"等待约一分钟后发送。配对码有效期为 30 分钟。":
    code?"有效至 "+new Date(state.expires).toLocaleTimeString()+"，配对成功后页面会自动更新。":"请重新生成配对码。";
  show("pairing","完成 QQ 配对");
}
let lastLiveCheck;
function renderCheckDigest(){
  const current=lastLiveCheck;
  const valid=!!(current&&state.active&&state.running&&current.bot===config.bot&&current.runId===state.runId);
  const button=$("openChecks");
  $("checkDigest").hidden=!valid;
  $("checkDigest").textContent=valid?current.label:"";
  button.title=valid?"功能自检 · "+current.label:"功能自检";
  if(valid)button.dataset.result=current.partial?"partial":"passed";
  else delete button.dataset.result;
}
function platformSummary(){
  if(state.active&&state.features){
    return "语音合成"+(state.features.speech?"已配置":"未配置")+" · AI 生图"+(state.features.draw?"已配置":"未配置");
  }
  if(state.cloud)return "可检查已部署的 Cloudflare 配置。";
  if(state.saved)return "恢复运行后可核对功能状态。";
  return config.remote?"关闭 SSH 隧道后，服务器上的 Alex 会继续运行。":"同一个 Alex，可以从微信或 QQ 继续聊。";
}
let installationView=false;
const space=$("workspace");
let spaceKey;
function desktop(op,extra={}){
  let browser="";
  if(config.remote){
    browser=localStorage.getItem("alex.device");
    if(!/^[a-f0-9]{64}$/.test(browser)){
      browser=(crypto.randomUUID()+crypto.randomUUID()).replaceAll("-","");
      localStorage.setItem("alex.device",browser);
    }
  }
  return api("desktop",{op,browser,...extra});
}
async function resumeSpace(key){
  try{
    const result=await desktop("resume");
    if(key!==spaceKey||!result.session||box.open&&!$("loginBox").hidden)return;
    sessionStorage.privateToken=result.session;
    showSpace();
  }catch(e){
    if(spaceKey===key&&space.hidden)$("gateInfo").textContent=e.message;
  }
}
function lockSpace(){
  sessionStorage.removeItem("privateToken");
  space.hidden=true;
  $("retrySpace").hidden=true;
  space.removeAttribute("src");
  $("gate").hidden=false;
}
function showSpace(){
  if(space.hasAttribute("src")&&!space.hidden)return;
  $("gate").hidden=true;
  space.hidden=false;
  space.src="/history";
}
function workspaceInfo(){
  if(space.hidden)return;
  space.contentWindow?.postMessage({kind:"alex-info",name:managementName(config.bot,config.botLabel),
    host:state.cloud?"Cloudflare":config.remote?"自建服务器":"本机服务器",
    model:state.cloud?"":state.model,target:state.deployment?.target,version:config.version},location.origin);
}
space.addEventListener("load",()=>{
  if(space.hidden)return;
  try{if(space.contentDocument?.querySelector("#dashboard"))return workspaceInfo()}catch{}
  space.hidden=true;
  $("gate").hidden=false;
  $("gateTitle").textContent="暂时无法连接管理服务";
  $("gateInfo").textContent="请检查客户端或 SSH 连接，重新加载不会修改机器人配置。";
  $("retrySpace").hidden=false;
});
$("retrySpace").onclick=()=>{$("retrySpace").hidden=true;showSpace()};
window.addEventListener("message",event=>{
  if(event.origin!==location.origin||event.source!==space.contentWindow||event.data!=="alex-lock")return;
  lockSpace();
  $("gateInfo").textContent="登录已结束。请重新验证身份。";
});
function dailyView(){
  const key=state.cloud?"cloud:"+state.deployment?.target:state.running&&(state.wx||state.paired)?state.runId:undefined;
  if(spaceKey!==key){
    if(spaceKey!==undefined)lockSpace();
    spaceKey=key;
    if(key&&sessionStorage.privateToken)showSpace();
    else if(key)resumeSpace(key);
  }
  if(!$("retrySpace").hidden)return;
  const available=state.cloud||state.running&&(state.wx||state.paired);
  $("private").hidden=!available;
  $("gateTitle").textContent=available?"日常管理":state.running?"等待 QQ 配对":"机器人尚未启动";
  $("gateInfo").textContent=available?"验证后即可查看仪表盘、聊天记录、记忆和资料，管理设置与备份。":
    state.running?"点击上方「继续配对」，完成后即可进入设置。":"点击上方「"+(state.active?"启动收信":"恢复运行")+"」加载已保存的设置。";
}
$("continuePair").onclick=()=>pairing(state.pair);
for(const id of ["showDaily","showSetup"]){
  $(id).onclick=()=>{
    if(installationView===(id==="showSetup"))return;
    installationView=id==="showSetup";
    render(state);
  };
}
function render(current){
  state=current;planStatus(current);renderCheckDigest();
  const {active,saved,wx,qq,paired,running,shared,persist}=state;
  $("platformTitle").textContent=(config.remote?"自建服务器 · ":"")+(wx&&qq?"管理聊天平台":"接入聊天平台");
  if(config.remote){
    $("trialHint").textContent="通过服务器测试模型和语气，消息不会发到微信或 QQ。";
    $("persistPlace").textContent="服务器上的";
  }
  const managed=!!(active||saved||state.cloud),daily=managed&&!installationView;
  const linked=state.deployment?.linked;
  $("daily").hidden=!daily;
  document.querySelector("main").hidden=daily;
  $("platforms").hidden=daily;
  $("modeSwitch").hidden=!managed;
  $("showDaily").setAttribute("aria-pressed",String(daily));
  $("showSetup").setAttribute("aria-pressed",String(!daily));
  $("continuePair").hidden=!(daily&&running&&qq&&!paired&&!state.cloud);
  $("manager").hidden=!managed&&!config.multiple;
  $("bots").hidden=!managed&&!config.multiple;
  $("runtimeBadge").hidden=!managed;
  if(managed)deploymentBadge($("runtimeBadge"),state.cloud);
  dailyView();
  $("toggle").hidden=!!state.cloud||!managed;
  $("save").textContent=active?"应用到机器人":"保存到安装配置";
  $("toggle").textContent=!active?"恢复运行":running?"停止收信":"启动收信";
  $("prefs").hidden=!active&&!state.cloud;
  $("platformHint").textContent=linked?"已保存原部署的管理记录。":platformSummary();

  $("wechat").lastChild.textContent=wx?"管理微信":"接入微信";
  $("qq").lastChild.textContent=qq?(paired?"管理 QQ":"继续配对"):"接入 QQ";
  $("runtimeTitle").textContent=managementName(config.bot,config.botLabel);
  const status=[];
  if(wx)status.push(!running?"微信已绑定":state.retry?"微信重试中":"微信收信中");
  if(qq)status.push(!running?"QQ 已配置":(!state.ready?"QQ 连接中":paired?"QQ 已连接":"QQ 等待配对"));
  if(wx&&paired&&shared)status.push("两端同步");
  $("running").textContent=active?[running?"运行中":"已停止",persist?"常驻保存":"临时运行",state.model,...status].filter(Boolean).join(" · "):"已保存常驻配置 · 恢复后将使用原密钥和平台绑定。";
  if(state.cloud){
    const target=state.deployment?.target;
    $("running").textContent=deployment&&deployment.target===state.deployment?.target?
      "已核对部署 · 微信已配置 · QQ "+(deployment.qq?"已配置":"未配置")+" · 实际收发请在私聊验证":
      "已保存管理记录 · 可通过功能自检重新核对部署";
    if(target)$("running").prepend(target+" · ");
    $("save").disabled=true;
    if(linked)notice($("saved"),"此处仅用于试聊。原部署的模型和角色保持不变。",true);
    $("prefs").textContent="管理部署";
    $("wechat").lastChild.textContent="管理微信";
    $("qq").lastChild.textContent="接入或管理 QQ";
    if(linked){
      $("prefs").textContent="核对部署";
      $("wechat").lastChild.textContent="微信设置";
      $("qq").lastChild.textContent="QQ 设置";
    }
  }else if(active){
    if(!persist)$("running").append(" · 退出进程会清除本次数据，请提前下载备份");
    if(state.plan&&!state.planState?.enabled)$("running").append(" · 模型未授权");
  }
  if(state.fault)notice($("runtimeNote"),"收信发生异常，请查看机器人设置中的运行与用量。");
  if(!managed&&config.multiple){
    $("runtimeTitle").textContent="正在配置新机器人";
    $("running").textContent="使用独立的账号和配置。可随时切回原机器人。";
  }
  if(installationView&&managed){
    $("platformTitle").textContent="安装与配置";
    $("platformHint").textContent="选择平台后，可新增机器人或管理当前连接。";
    $("wechat").lastChild.textContent="配置微信";
    $("qq").lastChild.textContent="配置 QQ";
  }
  if(box.open&&!$("pairing").hidden&&$("cloudPairCheck").hidden){
    if(paired)success("QQ 已成功配对。","qq");
    else if(!current.pair&&$("pairCode"))pairing(null);
  }
  clearTimeout(watch);
  if(active&&running)watch=setTimeout(()=>refresh().catch(showError),qq&&!paired?2200:12000);
}
async function refresh(){render(await control("status"))}
function choosePlace(){
  if(config.remote)return configure(channel);
  for(const el of document.querySelectorAll("[data-platform]"))el.hidden=el.dataset.platform!==channel;
  show("picker",(channel==="qq"?"接入 QQ":"接入微信")+" · 选择运行位置");
}
async function switchRobot(op,to,startChannel){
  if(working)return;
  working=true;
  const controls=box.querySelectorAll("button");
  for(const b of controls)b.disabled=true;
  try{
    const result=await api("bots",{op,from:config.bot,to});
    clearTimeout(watch);
    lockSpace();
    sessionStorage.admin=result.admin;
    if(startChannel)sessionStorage.setupChannel=startChannel;
    location.reload();
  }catch(e){
    working=false;
    for(const b of controls)b.disabled=false;
    showError(e);
  }
}
function managementName(id,label){
  return label||(id==="main"?"我的机器人":"机器人 "+id.slice(0,6));
}
function deploymentBadge(el,cloud){
  el.dataset.host=cloud?"cloud":config.remote?"remote":"local";
  el.textContent=cloud?"Cloudflare":config.remote?"自建服务器":"本机服务器";
}
function botOption(title,detail,fn,primary=false){
  const b=document.createElement("button"),heading=document.createElement("strong"),hint=document.createElement("small");
  b.type="button";b.onclick=fn;
  if(primary)b.className="primary";
  heading.textContent=title;hint.textContent=detail;
  b.append(heading,hint);$("botOptions").append(b);
  return b;
}
function editManagementName(bot,card,trigger){
  const form=$("botRename");
  const field=$("botLabel");
  const reset=$("resetBotLabel");
  card.after(form);
  field.value=bot.label||"";
  field.placeholder=managementName(bot.id,"");
  reset.hidden=!bot.label;
  $("botScope").textContent=bot.saved||bot.cloud?
    "仅用于管理，保存在"+(config.remote?"自建服务器":"本机")+"。聊天称呼和部署名保持不变。":
    "临时运行期间有效，退出后清除。聊天称呼保持不变。";
  notice(feedback,"");
  form.hidden=false;
  field.focus();field.select();
  $("cancelBotLabel").onclick=()=>{form.hidden=true;notice(feedback,"");trigger.focus()};
  async function save(label){
    if(working)return;
    working=true;
    const controls=box.querySelectorAll("button,input");
    const enabled=[...controls].filter(el=>!el.disabled);
    for(const el of enabled)el.disabled=true;
    try{
      const result=await api("bots",{op:"rename",from:config.bot,to:bot.id,label});
      form.hidden=true;
      drawBots(result);
      notice(feedback,label?"管理名称已保存。":"已恢复默认名称。",true);
      $("botOptions").querySelector('[data-robot="'+bot.id+'"] .editBot').focus();
    }catch(e){showError(e)}
    finally{
      working=false;
      for(const el of enabled)el.disabled=false;
      if(!form.hidden)field.focus();
    }
  }
  reset.onclick=()=>save("");
  form.onsubmit=e=>{
    e.preventDefault();
    const value=field.value.trim();
    if(!value){notice(feedback,messages.botLabel);field.focus();return}
    save(value);
  };
}
function drawBots({bots,current}){
  const form=$("botRename");
  form.hidden=true;
  $("botOptions").after(form);
  for(const row of $("botOptions").querySelectorAll(".botCard,.parkedBots"))row.remove();
  const savedList=document.createElement("details");savedList.className="parkedBots";
  const heading=document.createElement("summary");heading.textContent="已移除的机器人";savedList.append(heading);
  for(const bot of bots){
    const here=bot.id===current;
    if(bot.parked){
      const restore=botOption(managementName(bot.id,bot.label),"已移除 · 恢复到管理列表，保持停收",()=>switchRobot("restore",bot.id));
      restore.className="quiet";restore.dataset.parked=bot.id;savedList.append(restore);
      continue;
    }
    const configured=bot.cloud||bot.saved||bot.active;
    const title=managementName(bot.id,bot.label);
    if(here){
      config.botLabel=bot.label;
      if(configured){$("runtimeTitle").textContent=title;workspaceInfo()}
    }
    const card=document.createElement("div");
    card.className="botCard";card.dataset.robot=bot.id;
    const status=bot.cloud|| (bot.running?"收信中":bot.active?"已停止":bot.saved?"常驻配置":"待配置");
    const button=botOption(configured?title:"新机器人",[here?"当前":"",status].filter(Boolean).join(" · "),
      ()=>here?box.close():switchRobot("select",bot.id));
    button.className="selectBot";
    if(here)button.setAttribute("aria-current","true");
    card.append(button);
    if(configured){
      const badge=document.createElement("span");
      badge.className="hostBadge";
      deploymentBadge(badge,bot.cloud);
      button.append(badge);
      const edit=document.createElement("button");
      edit.type="button";edit.className="editBot";edit.textContent="改名";
      edit.setAttribute("aria-label","修改管理名称 · "+title);
      edit.onclick=()=>editManagementName(bot,card,edit);
      card.append(edit);
      if(here){
        const actions=document.createElement("div");actions.className="botActions";
        const life=document.createElement("button");life.type="button";life.className="editBot lifeButton";
        life.textContent="停用与删除";life.onclick=()=>openLife(bot);
        actions.append(edit,life);card.append(actions);
      }
    }
    $("botOptions").append(card);
  }
  if(savedList.childElementCount>1)$("botOptions").append(savedList);
}
async function botPicker(name){
  const label=name==="qq"?"QQ":"微信";
  show("botPicker",name?"配置"+label:"机器人管理");
  $("botRename").hidden=true;
  $("botOptions").after($("botRename"));
  $("botOptions").replaceChildren();
  $("botHint").textContent=name?"这次要为哪个机器人配置"+label+"？":"选择要管理的机器人。";
  $("botFoot").textContent="切换后会清空当前试聊和未保存的输入。后台运行的机器人会继续收信。";
  if(state.active||state.saved||state.cloud){
    botOption("新增机器人","从空白配置开始，绑定、聊天和记忆相互独立。",()=>switchRobot("create",undefined,name),true);
  }
  if(name){
    botOption("管理当前机器人",managementName(config.bot,config.botLabel),()=>{
      box.addEventListener("close",()=>{
        installationView=false;render(state);openChannel(name);
      },{once:true});
      box.close();
    });
    return;
  }
  try{
    const {bots,current}=await api("bots",{op:"list"});
    if(!box.open||$("botPicker").hidden||$("routeTitle").textContent!=="机器人管理")return;
    if(!config.remote)botOption("连接已有自建服务器","通过 SSH 打开服务器上的机器人管理。",()=>{channel="manage";hostPage(1)});
    drawBots({bots,current});
  }catch(e){showError(e)}
}
$("bots").onclick=()=>botPicker();
for(const name of ["qq","wechat"])$(name).onclick=()=>{
  if(installationView&&(state.active||state.saved||state.cloud))return botPicker(name);
  openChannel(name);
};
function openChannel(name){
  channel=name;
  if(state.deployment?.linked){
    if(space.hidden)return $("private").click();
    space.contentWindow.postMessage("alex-"+name,location.origin);
    return;
  }
  if(!state.active&&state.saved){$("toggle").focus();notice($("runtimeNote"),"请先恢复已保存的连接。");return}
  if(name==="qq"&&state.qq&&!state.paired&&state.running)return pairing(state.pair);
  if(state[name==="wechat"?"wx":"qq"])return configure("update");
  if(state.active)return configure(name);
  if(state.cloud){document.querySelector('[data-view=cloud]').click();return}
  choosePlace();
}
for(const b of $("routes").children)b.onclick=()=>{
  if(b.dataset.view==="desktop")return configure(channel);
  if(b.dataset.view==="host")return hostPage(0);
  const linked=state.deployment?.linked;
  $("cloudNote").textContent=linked?"使用本机已登录的 Cloudflare 账户核对当前 Worker 的身份、生产版本和平台配置。不会修改或升级机器人。":
    state.cloud?"读取已登录账户，重新核对当前部署。":"登录后先查找已有的 Alex。新建需先接入微信，模型服务单独计费。";
  $("cloudLogin").textContent=linked?"重新登录 Cloudflare":"登录 Cloudflare";
  $("cloudList").textContent=linked?"重新核对":lookupLabel;
  show("cloud",linked?"核对部署":"Cloudflare Workers",state.cloud?null:choosePlace);
  watchTools("cloudCheck");
};
let hostStep=0,linkSession,linkTimer,sshJob;
$("manageHost").onclick=()=>hostPage(1);
function endLink(){
  clearTimeout(linkTimer);
  if(linkSession)api("tunnel",{op:"cancel",id:linkSession.id}).catch(()=>{});
  if(sshJob)api("ssh",{op:"stop",id:sshJob.id}).catch(()=>{});
  sshJob=null;
  $("sshForm").hidden=false;
  $("sshWatch").hidden=true;
  linkSession=null;
  $("linkDigits").replaceChildren();
}
function hostPage(step){
  if(step!==2)endLink();
  hostStep=step;
  const platform=channel==="qq"?"QQ":"微信";
  if(channel==="manage"&&!updateLink)show("host","管理自建服务器",step===2?()=>hostPage(1):()=>botPicker());
  else show("host",updateLink?"自建服务器 · 连接并检查更新":"自建服务器 · 接入 "+platform,updateLink?step===2?()=>hostPage(1):null:step?()=>hostPage(step-1):choosePlace);
  for(const [index,el] of [...$("host").querySelectorAll(".steps span")].entries()){
    el.classList.toggle("done",index<step);
    if(index===step)el.setAttribute("aria-current","step");
    else el.removeAttribute("aria-current");
  }
  for(const [index,el] of [...$("host").querySelectorAll("section")].entries())el.hidden=index!==step;
  if(!step)$("serverSetup").querySelector("details").open=false;
  $("hostNext").hidden=step===2;
  $("hostNext").textContent=step?"连接服务器":"下一步";
  $("linkDestination").textContent="确认后优先打开已有机器人的日常管理。新机器人将继续接入 "+platform+"，沿用你选的名字、语气和难度，试聊密钥和聊天内容不会转移。";
  if(channel==="manage")$("linkDestination").textContent="确认后进入服务器上的机器人管理。不会传送本机的模型、设置或聊天。";
  if(updateLink)$("linkDestination").textContent="确认后将一起检查客户端和服务器版本，不会修改聊天平台。";
}
async function waitForLink(session){
  if(linkSession!==session||!box.open)return;
  try{
    const result=await api("tunnel",{op:"poll",id:session.id});
    if(linkSession!==session||!box.open)return;
    if(result.updateConnected){
      linkSession=null;sshJob=null;box.close();
      window.dispatchEvent(new Event("server-connected"));return;
    }
    if(result.ticket){
      linkSession=null;
      sshJob=null;
      $("linkDigits").replaceChildren();
      $("linkStatus").textContent="已确认，正在进入服务器…";
      // The destination is fixed. Only the one-use ticket and public persona choices cross over.
      location.replace("http://127.0.0.1:47821/#"+result.ticket+(updateLink||channel==="manage"?"":"."+encodeURIComponent(JSON.stringify(session.choice))));
      return;
    }
    const left=Math.ceil((session.until-Date.now())/1000);
    if(left<=0)throw Error(messages.linkExpired);
    $("linkStatus").textContent="等待服务器确认 · "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
    linkTimer=setTimeout(()=>waitForLink(session),1000);
  }catch(e){
    if(linkSession!==session||!box.open)return;
    hostPage(1);
    showError(e);
  }
}
function requestApproval({id,code},choice){
  linkSession={id,choice,until:Date.now()+120000};
  hostPage(2);
  $("linkDigits").replaceChildren(commandCopy(code,"复制服务器确认码"));
  $("linkStatus").textContent="等待服务器确认 · 2:00";
  waitForLink(linkSession);
}
async function checkSSH(job){
  if(sshJob!==job||!box.open)return;
  try{
    const result=await api("ssh",{op:"check",id:job.id});
    if(sshJob!==job||!box.open)return;
    if(!result.pending)return requestApproval(result,job.choice);
    if(Date.now()>=job.until)throw Error(messages.sshTimeout);
    linkTimer=setTimeout(()=>checkSSH(job),800);
  }catch(e){
    if(sshJob!==job||!box.open)return;
    hostPage(1);
    showError(e);
  }
}
task("sshExisting",async()=>{
  const choice=updateLink||channel==="manage"?{}:selected();
  requestApproval(await api("tunnel",{op:"begin",channel}),choice);
});
task("hostNext",async()=>{
  if(!hostStep)return hostPage(1);
  if(sshJob)return hostPage(1);
  const choice=updateLink||channel==="manage"?{}:selected();
  const port=$("sshPort").value.trim();
  if(!/^\d{1,5}$/.test(port))throw Error(messages.sshInput);
  const {id}=await api("ssh",{op:"start",channel,host:$("sshHost").value.trim(),user:$("sshUser").value.trim(),port:Number(port)});
  sshJob={id,choice,until:Date.now()+115000};
  $("sshForm").hidden=true;
  $("sshWatch").hidden=false;
  $("hostNext").textContent="取消连接";
  const current=sshJob;
  linkTimer=setTimeout(()=>checkSSH(current),500);
});
window.addEventListener("pagehide",endLink);
const lookupLabel=$("cloudList").textContent;
let toolTimer,toolView=0;
function stopToolWatch(){
  clearTimeout(toolTimer);
  toolView++;
}
function renderTools({phase,version,reason,error}){
  const pending=phase==="checking"||phase==="installing";
  const ready=phase==="ready";
  const descriptions={
    checking:["正在检查部署工具…","正在确认本机的 Wrangler 能否运行。"],
    missing:["首次使用需安装部署工具","将通过 npm 下载 Wrangler 和相关依赖，仅安装到当前目录。安装后由你选择是否登录。"],
    installing:["正在安装部署工具…","请保持联网和启动窗口运行。可以先关闭此弹窗，稍后回来查看进度。"],
    ready:["部署工具已就绪","Wrangler "+version+" 已通过检查，可以继续登录或读取本机已登录的账户。"],
    failed:["部署工具暂不可用",error||messages[reason]||messages.toolInstall]
  };
  const [title,hint]=descriptions[phase];
  $("toolTitle").dataset.state=phase;
  if($("toolTitle").textContent!==title||$("toolHint").textContent!==hint){
    $("toolTitle").textContent=title;
    $("toolHint").textContent=hint;
  }
  $("toolBar").hidden=!pending;
  $("cloudActions").hidden=!ready;
  $("cloudInstall").hidden=pending||ready;
  $("cloudInstall").textContent=error?"重新检查":phase==="failed"?"重试安装":"一键安装部署工具";
  $("cloudInstall").onclick=()=>watchTools(error?"cloudCheck":"cloudInstall");
  return pending;
}
async function watchTools(op){
  const view=toolView;
  if(op!=="cloudProgress")renderTools({phase:op==="cloudInstall"?"installing":"checking"});
  let result;
  try{result=await control(op)}
  catch(e){result={phase:"failed",error:e.message}}
  if(view!==toolView||!box.open||$("cloud").hidden)return;
  if(renderTools(result))toolTimer=setTimeout(()=>watchTools("cloudProgress"),700);
  else if(result.phase==="ready"&&state.deployment?.linked)await verifyLinked("cloudInspect",view);
}
async function verifyLinked(op,view){
  const target=state.deployment.target;
  const current=()=>view===toolView&&box.open&&!$("cloud").hidden;
  $("cloudActions").hidden=true;
  $("toolTitle").dataset.state="checking";
  $("toolTitle").textContent=op==="cloudLogin"?"正在登录并核对部署…":"正在核对部署…";
  $("toolHint").textContent=target;
  $("toolBar").hidden=false;
  try{
    const result=await control(op);
    if(!current())return;
    if(!result.linked||result.target!==target||state.deployment?.target!==target)throw Error(messages.cloudChanged);
    deployment=result;
    render(state);
    $("toolTitle").dataset.state="ready";
    $("toolTitle").textContent="部署核对通过";
    $("toolHint").textContent=[target,"生产版本 · "+(result.current||"未标记版本"),
      "微信已配置 · QQ "+(result.qq?"已配置":"未配置"),"实际收发请在私聊中验证。"].join("\n");
    $("close").textContent="完成";
  }catch(e){
    if(!current())return;
    deployment=null;
    render(state);
    $("toolTitle").dataset.state="failed";
    $("toolTitle").textContent="未能核对部署";
    $("toolHint").textContent=target+"\n"+(e.message===messages.discovery?"请确认登录的是原 Cloudflare 账户，并检查读取权限和网络。":e.message);
    $("cloudActions").hidden=false;
  }finally{
    if(current())$("toolBar").hidden=true;
  }
}
function domain(){
  try{
    const u=new URL($("service").value.trim());
    if(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash)return u;
  }catch{}
}
const providerTools=modelTools("service","accessKey","accept","modelName","listModels","domain",readProvider,feedback,"bind");
$("switchModel").onchange=()=>{
  $("provider").hidden=!$("switchModel").checked;
  $("currentPlanLimits").hidden=!state.plan||!$("provider").hidden;
  $("switchHint").hidden=$("provider").hidden;
  setupAccount.configure(action==="cloudUpdate",$("switchModel").checked&&!!state.plan);
  if(!$("provider").hidden&&!state.plan)$("service").focus();
  $("mediaOptions").hidden=!!state.plan;
};
$("companion").onchange=()=>{
  $("think").disabled=!$("companion").checked;
  if($("think").disabled)$("think").checked=false;
};
function configure(mode){
  const choice=selected();
  action=mode;
  clearSecrets();
  const updatingCloud=mode==="cloudUpdate",update=mode==="update"||updatingCloud,qq=["qq","cloudQQ"].includes(mode),cloud=mode.startsWith("cloud");
  const deploy=mode==="cloudDeploy";
  $("joinRow").hidden=update||(!state.active&&mode!=="cloudQQ");
  $("join").checked=false;
  $("persist").checked=false;
  $("persistRow").hidden=!!state.active||cloud;
  $("memoryGuide").hidden=!!state.active||cloud;
  $("advanced").hidden=$("advancedFeatures").hidden=!update;
  $("setupCheckBox").hidden=$("setupMedia").hidden=!(update||!state.active&&!deploy&&mode!=="cloudQQ");
  $("firstAI").hidden=mode!=="cloudQR";
  $("initialAI").checked=false;
  $("checkHint").textContent=updatingCloud?"核对已保存的部署配置。未应用的修改不计入结果。":update?"检查当前表单，检测不会保存或更改运行配置。":"先检测主模型，再选择开启看图或听原声。缺少的能力可补配，也可仅用文字。";
  $("mediaOptions").open=$("independent").open=false;
  if(!update&&!$("setupMedia").hidden){
    serviceForm();
    for(const key of mediaKeys)$(key).value="";
  }
  $("switchHint").hidden=true;
  $("switchHint").textContent=updatingCloud?"更换云端聊天凭据会重置同一服务商的媒体模型。请先核对开启的记忆、图片、语音和文件权限。独立服务保持不变。":"切换聊天服务商或账号会重置同一服务商的媒体模型，后续已授权的上下文、原声与图片可交给新模型。独立服务保持不变。";
  $("renewCredentials").hidden=updatingCloud;
  $("refreshWX").hidden=!state.wx;
  $("refreshQQFields").hidden=!state.qq;
  $("deployment").hidden=!updatingCloud;
  if(updatingCloud){
    $("webOrigin").value=deployment.settings.profileOrigin;
    $("domainConsent").checked=$("bindDomain").checked=false;
    $("workersAI").checked=deployment.settings.workersAI;
    $("recoverPair").hidden=!deployment.qq;
    $("deploymentStatus").textContent=(deployment.recovered?"已恢复安装记录。":"")+"账户、安装标记和必要凭据已核对。"+(deployment.qq?"QQ 已配置，实际在线状态请在私聊发送 /status 检查。":"可通过首页 QQ 入口添加第二个平台。");
  }
  $("switchModel").checked=false;
  $("qqFields").hidden=!qq;
  $("cloudChoice").hidden=mode!=="cloudQR";
  $("confirmBox").hidden=!(mode==="cloudQQ"||updatingCloud||deploy);
  $("provider").hidden=!!state.active||mode==="cloudQQ"||updatingCloud||deploy;
  $("currentPlanLimits").hidden=cloud||!state.plan||!$("provider").hidden;
  $("service").value=state.base||$("base").value;
  providerTools.changeBase();
  $("modelName").value=state.plan?"":state.model||$("model").value;
  setupAccount.configure(cloud,!$("provider").hidden&&!!trialAccount.choice());
  $("mediaOptions").hidden=!!state.plan||(!$("provider").hidden&&$("setupAPI").hidden);
  $("summary").textContent=cloudTarget&&cloud?"请核对目标 Worker。确认后，凭据将写入你的 Cloudflare 账户。":
    (update?choice.nickname+" · "+state.model+" · "+state.base:
    state.active?"沿用 "+state.settings.nickname+" 和 "+state.model+"，"+(state.persist?"新凭据也将保存到本机受限文件，未加密。":"退出进程后清除凭据。"):
    choice.nickname+" · "+config.styles.find(x=>x[0]===choice.style)[1]+" · "+config.levels.find(x=>x[0]===choice.level)[1]+(cloud?" · 扫码后确认部署":" · 接入后开始收信"));
  if(config.remote)$("summary").textContent="服务器已连接 · "+$("summary").textContent.replace("本机受限文件","服务器受限文件");
  if(cloudTarget&&cloud)$("summary").append(commandCopy(cloudTarget,"复制目标 Worker 名称"));
  if(update){
    const saved=updatingCloud?deployment.settings:state.settings;
    serviceForm(updatingCloud?Object.fromEntries(deployment.independent.map(k=>[k,{}])):state.services);
    for(const key of mediaKeys)$(key).value=saved[key]==="disabled"?"":(saved[key]??"");
    for(const key of ["companion","think","speaking"])$(key).checked=!!saved[key];
    $("companion").onchange();
  }
  $("bind").textContent=updatingCloud?"应用设置并升级 Worker":update?(state.running?"应用设置并重新连接":"应用设置并保持停收"):deploy?"确认新建并部署":qq?(cloud?"确认绑定 QQ":"验证并获取配对码"):"获取微信二维码";
  show("configure",updatingCloud?"管理 Cloudflare 部署":update?"运行设置":deploy?"确认部署到 Cloudflare":qq?"接入 QQ":"接入微信",state.active||config.remote?null:choosePlace);
}
function serviceForm(existing={}){
  const container=$("serviceRows");
  container.replaceChildren();
  for(const [key,title] of Object.entries({vision:"看图",audio:"原声听音",speech:"语音合成",image:"AI 生图",pdf:"PDF 生词识别"})){
    const row=document.createElement("details"),summary=document.createElement("summary");
    row.dataset.kind=key;
    const current=existing[key];
    summary.textContent=title+(current?" · "+(current.model?current.model+" @ "+new URL(current.base).host:"已配置或停用"):"");
    row.append(summary);
    if(key==="speech"){
      const hint=document.createElement("small");
      hint.textContent="填写兼容 /audio/speech 的服务根地址（含版本路径）。须返回 MP3。音色留空时沿用朗读设置或 alloy。"+(current?.voice?" 当前独立音色 · "+current.voice:"");
      row.append(hint);
    }
    for(const [id,label,type] of [["base","HTTPS 接口地址","url"],["key","独立 API Key","password"],["model","模型 ID","text"],...(key==="speech"?[["voice","音色 ID（可选）","text"]]:[]),["consent","允许此服务接收请求和密钥","checkbox"],["remove","移除独立服务","checkbox"]]){
      if(id==="remove"&&!current)continue;
      const field=document.createElement("label"),input=document.createElement("input");
      input.type=type;input.name=id;input.autocomplete="off";
      field.className=type==="checkbox"?"check":"field";
      if(type==="checkbox")field.append(input,label);else field.append(label,input);
      row.append(field);
    }
    const probe=document.createElement("button"),note=document.createElement("small");
    probe.className="quiet";probe.textContent="测试接口连接";
    probe.onclick=async()=>{
      probe.disabled=true;
      try{
        const v=serviceData(row);
        const r=await api("probe",{credentials:{...v,model:""},consent:v.consent});
        note.textContent="模型列表可访问 · "+r.elapsedMs+" ms。未调用媒体模型。可到「功能自检」验证实际能力。";
      }catch(e){note.textContent=e.message}finally{probe.disabled=false}
    };
    row.append(probe,note);
    container.append(row);
  }
}
function serviceData(row){
  const values={};
  for(const input of row.querySelectorAll("input"))values[input.name]=input.type==="checkbox"?input.checked:input.value.trim();
  return values;
}
function readServices(){
  const services={};
  for(const row of $("serviceRows").children){
    const v=serviceData(row);
    if(v.remove)services[row.dataset.kind]=null;
    else if(v.base||v.key||v.model||v.voice||v.consent)services[row.dataset.kind]=v;
  }
  return services;
}
function readProvider(){
  const plan=setupAccount.selected();if(plan)return plan;
  if(!domain()||!$("accessKey").value.trim())throw Error("请填写有效的 HTTPS 接口和 API Key。");
  if(!$("accept").checked)throw Error("请先核对服务商并勾选授权。");
  return {base:domain().href,key:$("accessKey").value.trim(),model:$("modelName").value.trim()};
}
async function pollQR(current,pin){
  if(job!==current)return;
  try{
    const result=await control("poll",{job:current,pin});
    if(job!==current)return;
    if(result.stage){
      $("verifyPin").hidden=result.stage!=="pin";
      $("scanText").textContent=result.stage==="pin"?"输入微信显示的数字继续。":result.stage==="wait"?"请用本人微信扫码，并在手机上确认。":"已扫码，等待手机确认。";
      if(result.stage!=="pin")setTimeout(()=>pollQR(current),1200);
      return;
    }
    job=null;
    if(result.target){cloudTarget=result.target;return configure("cloudDeploy")}
    render(result);
    success("微信已绑定。");
  }catch(e){if(job===current){$("qrImage").hidden=true;$("scanText").textContent="请返回重试。";showError(e)}}
}
$("submitPin").onclick=()=>{
  $("verifyPin").hidden=true;
  pollQR(job,$("pin").value);
  $("pin").value="";
};
function mediaDraft(){
  const extras={};
  if(!$("mediaOptions").hidden)for(const key of mediaKeys)extras[key]=$(key).value.trim()||(["imageModel","speechModel"].includes(key)?"disabled":"");
  if(action==="cloudQR")extras.workersAI=$("initialAI").checked;
  return {extras,services:readServices()};
}
task("bind",async()=>{
  if(!$("joinRow").hidden&&!$("join").checked)throw Error(messages.consent);
  const data={choice:selected(),join:$("join").checked,persist:$("persist").checked,account:$("account").value,confirm:$("confirmTarget").value.trim()};
  if(!$("provider").hidden){
    data.credentials=readProvider();
    if(!data.credentials.model)throw Error("请选择或填写聊天模型。");
  }
  if(!state.active&&!$("setupMedia").hidden&&action!=="cloudUpdate"&&!await reviewedSetup()){
    showSetupChecks();
    return;
  }
  if(!$("qqFields").hidden&&!$("qqScanView").hidden&&!scanId)throw Error("请等待 QQ 扫码确认。");
  if(!$("qqFields").hidden&&scanId)data.scanId=scanId;
  else if(!$("qqFields").hidden)Object.assign(data,{appId:$("appId").value.trim(),secret:$("secret").value.trim()});
  if(!$("setupMedia").hidden)Object.assign(data,mediaDraft());
  if(!state.active&&!$("setupMedia").hidden&&action!=="cloudUpdate")Object.assign(data.extras,initialInputs);
  if(action==="update"||action==="cloudUpdate"){
    if((data.credentials?.kind==="chatgpt"||!data.credentials&&state.plan)&&$("speaking").checked&&
       !(Object.hasOwn(data.services,"audio")?data.services.audio:state.services?.audio))
      throw Error("账号聊天需要另配独立听音服务才能开启英语成长。");
    if(action==="cloudUpdate"){
      const origin=$("webOrigin").value.trim().toLowerCase().replace(/\/$/,"");
      if(origin&&!/^https:\/\/[a-z0-9.-]+$/.test(origin))throw Error(messages.domain);
      Object.assign(data.extras,{profileOrigin:origin,shared:!!origin,workersAI:$("workersAI").checked});
      data.domainConsent=$("domainConsent").checked;
      data.bindDomain=$("bindDomain").checked;
      if((data.bindDomain||deployment.settings.profileOrigin!==origin)&&!data.domainConsent)throw Error(messages.domain);
      if(!origin&&($("companion").checked||$("speaking").checked))throw Error("请先配置私人网页，或关闭主动陪伴和英语成长。");
    }

    for(const key of ["companion","think","speaking"])data.extras[key]=$(key).checked;
  }
  const result=await control(action==="wechat"?"wx":action,data);
  clearSecrets();
  if(result.job){
    job=result.job;
    $("verifyPin").hidden=true;
    $("qrImage").hidden=false;
    $("qrImage").src=result.image;
    $("scanText").textContent="请用本人微信扫码，并在手机上确认。";
    show("scan","微信扫码绑定",()=>configure(action));
    pollQR(job);
  }else if(result.deployed){
    if(result.pair)return pairing(result.pair,true);
    await refresh().catch(()=>{state.cloud=true});
    success("已部署 "+result.deployed+"。请等待约一分钟再验证。","wechat",true,!!result.origin);
  }else{
    render(result);
    if(result.qq&&!result.paired)return pairing(result.pair);
    if(action==="update"){apply(state.settings);box.close();notice($("runtimeNote"),state.running?"已应用新设置，正在重新连接。":"已应用新设置，收信仍处于停止状态。",true)}
  }
});
async function connectedCloud(result){
  deployment=result;
  installationView=false;
  await refresh();
  box.close();
  notice($("runtimeNote"),"");
}
$("newDeployment").onclick=()=>configure("cloudQR");
for(const op of ["cloudLogin","cloudList"])task(op,async()=>{
  if(state.deployment?.linked)return verifyLinked(op,toolView);
  const result=await control(op);
  cloudTarget=null;
  if(result.linked)return connectedCloud(result);
  if(result.target){
    deployment=result;cloudTarget=result.target;
    if(!state.cloud||result.recovered)return connectedCloud(result);
    if(channel==="qq"&&!result.qq)return configure("cloudQQ");
    if(!state.choice)apply(result.settings);
    return configure("cloudUpdate");
  }
  $("account").replaceChildren(...result.accounts.map(a=>new Option(a.name+" · …"+a.id.slice(-8),a.id)));
  if(!result.matches.length&&channel!=="qq")return configure("cloudQR");
  const list=$("foundBots");
  list.replaceChildren();
  $("foundNote").textContent=result.partial?"部分部署未能核对。以下只列出已验证的机器人，可返回重试。":
    result.matches.length?"选择要在本机管理的机器人。":"这个账户下没有找到可管理的 Alex。请先接入微信，再添加 QQ。";
  $("newDeployment").hidden=result.partial;
  $("newDeployment").textContent=channel==="qq"?"新建机器人 · 先接入微信，再添加 QQ":"另建一个微信机器人";
  const known=config.multiple?(await api("bots",{op:"list"})).bots:[];
  for(const entry of result.matches){
    const existing=known.find(bot=>bot.cloud===entry.target);
    const button=document.createElement("button"),title=document.createElement("strong"),detail=document.createElement("small");
    title.textContent=entry.target;
    detail.textContent="账户 …"+entry.account+" · "+(entry.qq?"微信和 QQ":"微信")+" · "+(entry.current||"未标记版本")+(existing?" · 切换到已有配置":" · 连接并管理");
    button.append(title,detail);
    button.onclick=async()=>{
      if(working)return;
      if(existing)return switchRobot("select",existing.id);
      working=true;
      for(const b of box.querySelectorAll("button"))b.disabled=true;
      try{
        notice(feedback,"正在重新核对生产版本…");
        await connectedCloud(await control("cloudLink",{ticket:entry.ticket,confirm:entry.target}));
      }catch(e){showError(e)}
      finally{working=false;for(const b of box.querySelectorAll("button"))b.disabled=false}
    };
    list.append(button);
  }
  show("found",result.matches.length?"找到已有的 Alex":"先接入微信",()=>document.querySelector("[data-view=cloud]").click());
});
task("toggle",async()=>{
  const op=!state.active?"resume":state.running?"stop":"start";
  render(await control(op));
  if(op==="resume")apply(state.settings);
  notice($("runtimeNote"),state.running?"已启动，请在已绑定的私聊中发送以下指令检查连接。":"收信已停止。保持进程打开可随时重新启动。",true);
  if(state.running&&(state.wx||state.paired)){
    const chat=document.createElement("div");
    chat.className="chatCheck";
    chat.append(state.wx&&state.paired?"微信或 QQ 私聊":state.wx?"微信私聊":"QQ 私聊",commandCopy("/status"));
    $("runtimeNote").append(chat);
  }else if(state.running)notice($("runtimeNote"),"已启动。请点「继续配对」，用本人 QQ 私聊完成绑定。",true);
});
$("prefs").onclick=()=>{
  if(!state.cloud)return configure("update");
  channel="wechat";
  document.querySelector("[data-view=cloud]").click();
};
$("ticket").addEventListener("paste",e=>{
  const ticket=e.clipboardData?.getData("text/plain")?.match(/ALX1[a-f0-9]{48}/)?.[0];
  if(!ticket)return;
  e.preventDefault();
  $("ticket").value=ticket;
  $("login").focus();
});
task("rotate",async()=>{render(await control("rotate"));pairing(state.pair)});
$("deviceUpgrade").onclick=()=>{
  box.close();
  $("openUpdate").click();
};
task("private",async()=>{
  $("deviceUpgrade").hidden=true;
  $("deviceStart").hidden=false;
  $("deviceStart").textContent="生成确认指令";
  $("deviceInfo").textContent=state.persist?"本次授权保存在受限的本机或服务器存储中。":"临时运行只保留到本次进程结束。";
  if(spaceKey){
    try{
      const trusted=await desktop("resume");
      if(trusted.session){sessionStorage.privateToken=trusted.session;showSpace();return}
    }catch(e){
      if(state.cloud&&e.message===messages.wrangler){$("prefs").click();return}
      if(e.message!==messages.deviceUpgrade&&e.message!==messages.settingsUnavailable)throw e;
    }
  }
  if(state.cloud){
    let verified;
    try{verified=await desktop("prepare")}
    catch(e){
      if(e.message===messages.wrangler||e.message===messages.noSettings&&!state.deployment?.linked){
        $("prefs").click();showError(e);return;
      }
      throw e;
    }
    if(!verified.origin)throw Error(state.deployment?.linked?"当前部署尚未启用私人网页。请先为原部署配置 HTTPS 地址。":"请先在「管理部署」配置私人网页的 HTTPS 地址。");
    $("deviceUpgrade").hidden=!verified.upgrade;
    $("deviceStart").hidden=!!verified.upgrade;
    $("deviceInfo").textContent="已核对 "+verified.origin+"。"+(verified.upgrade?"当前机器人需要升级才能接收设备确认指令。也可在私聊发送 /setting，复制未打开的登录链接，在下方临时登录。":"授权凭据保存在本机受限文件中。");
  }
  if(!$("deviceStart").hidden&&(state.cloud||state.persist))$("deviceInfo").textContent+=" 授权本设备最多 90 天，再次绑定会替换原设备。可在设置中撤销。";
  show("loginBox","验证身份");
});
task("refreshWX",async()=>{
  const result=await control("refreshWX");job=result.job;
  $("qrImage").hidden=false;$("qrImage").src=result.image;
  $("verifyPin").hidden=true;
  $("scanText").textContent="请使用原微信账号扫码确认。";
  show("scan","更新微信凭据",()=>configure("update"));
  pollQR(job);
});
task("refreshQQ",async()=>{
  render(await control("refreshQQ",{appId:$("sameApp").value.trim(),secret:$("sameSecret").value.trim()}));
  box.close();notice($("runtimeNote"),"已更新同一 QQ 应用的凭据。",true);
});
task("deviceStart",async()=>{
  clearApproval();
  $("ticketLogin").open=false;
  const {id,code}=await desktop("start");
  approval=id;
  $("deviceStart").hidden=true;
  const challenge=$("deviceChallenge"),status=document.createElement("strong"),hint=document.createElement("small");
  const until=Date.now()+120000;
  challenge.hidden=false;
  hint.textContent="将下方指令单独发送到已绑定的微信或 QQ 私聊。确认后自动打开设置。只发送自己生成的指令。";
  challenge.replaceChildren(status,hint,commandCopy("/approve "+code,"复制设备确认指令"));
  function failed(e){
    if(approval!==id)return;
    clearApproval();
    $("deviceStart").hidden=false;
    $("deviceStart").textContent="重新生成确认指令";
    showError(e);
  }
  function tick(){
    const seconds=Math.ceil((until-Date.now())/1000);
    if(seconds<=0)return failed(Error(messages.deviceExpired));
    status.textContent="等待私聊确认 · 剩余 "+seconds+" 秒";
  }
  approvalTimer=setInterval(tick,1000);
  tick();
  async function check(){
    if(approval!==id)return;
    try{
      const result=await desktop("poll",{request:id});
      if(approval!==id)return;
      if(!result.session){setTimeout(check,2400);return}
      approval=null;
      sessionStorage.privateToken=result.session;
      $("details").close();showSpace();
    }catch(e){failed(e)}
  }
  setTimeout(check,1300);
});
$("ticketLogin").ontoggle=$("ticket").oninput=()=>notice($("ticketFeedback"),"");
task("login",async()=>{
  const ticket=$("ticket").value.match(/ALX1[a-f0-9]{48}/)?.[0];
  if(!ticket)return notice($("ticketFeedback"),"请粘贴完整的一次性凭证。");
  const res=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json","X-Admin":sessionStorage.admin},body:JSON.stringify({ticket})});
  if(!res.ok||!res.headers.get("X-Private"))return notice($("ticketFeedback"),"登录未完成，请检查凭证是否已过期或使用。");
  sessionStorage.privateToken=res.headers.get("X-Private");

  $("ticket").value="";
  box.close();showSpace();
});
window.addEventListener("pagehide",clearSecrets);
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
init().then(async()=>{
  await refresh();
  const requested=sessionStorage.setupChannel;
  delete sessionStorage.setupChannel;
  if(sessionStorage.lifeNotice){
    const text=sessionStorage.lifeNotice;delete sessionStorage.lifeNotice;
    show("botPicker","操作完成");$("botOptions").replaceChildren();$("botHint").textContent=text;
    $("botFoot").textContent="其他机器人的收信和数据保持原样。";
    if(config.multiple)botOption("返回机器人管理","查看其他机器人或恢复已移除的配置",()=>botPicker());
    window.dispatchEvent(new Event("alex-ready"));return;
  }
  if(config.updateLink||(sessionStorage.updateResult&&!config.plan)){$("openUpdate").click();return}
  window.dispatchEvent(new Event("alex-ready"));
  if(state.active)apply(state.settings);
  else if(state.cloud&&state.choice){
    apply(state.choice);
    notice($("saved"),"调整角色后，请在「管理部署」核对并升级。",true);
  }
  if(config.manageServer)return botPicker();
  if(["wechat","qq"].includes(requested)&&!state.active&&!state.saved&&!state.cloud){
    openChannel(requested);
  }else if(config.pairedChannel&&state.saved&&!state.active){
    notice($("runtimeNote"),"已连接服务器。请先点「恢复运行」使用原来的配置。",true);
    $("toggle").focus();
  }else if(config.pairedChannel&&(state.active||state.cloud)){
    notice($("runtimeNote"),"已连接服务器，正在管理原有机器人。可在「安装与配置」中选择要接入的平台。",true);
  }else if(config.pairedChannel)$(config.pairedChannel).click();
  else if(!state.active&&!state.cloud&&config.channel&&!state.saved)$(config.channel).click();
}).catch(e=>{
  $("blocked").hidden=false;
  $("blocked").textContent=e.message;
  for(const el of document.querySelectorAll("main,.channels"))el.inert=true;
});


// Only the trusted local view can stage or activate a desktop update.
;(()=>{
  const dialog=$("updates"),next=$("updateNext"),later=$("updateLater"),progress=$("updateProgress");
  const bridge=window.chrome?.webview,server=$("updateServer");
  const desktop=()=>bridge&&!config.remote&&!config.sourceUpdates;
  let initialized=false,started=false,auto=false,waiting=false,pending,run,seq=0,locked=false,accepted,resuming;
  const label=()=>config.remote?"自建服务器":desktop()?"桌面客户端":"本机程序";
  const current=()=>label()+"  "+config.version+(state.cloud?"\nCloudflare  "+(state.deployment?.target||"正在核对"):config.pairedServer?"\n自建服务器 · SSH 已授权":!config.remote&&(state.saved||state.active)?"\n本机机器人":"");
  function renderNotes(offer){
    const box=$("updateNotes"),history=config.releaseNotes||[];
    const current=history.find(entry=>entry.version===config.version);
    const older=history.filter(entry=>rank(entry.version)<rank(config.version));
    const node=(tag,text)=>{
      const el=document.createElement(tag);
      if(text)el.textContent=text;
      return el;
    };
    function entry(parent,label,{version,date,items}){
      const line=node("div");
      line.append(node("strong",label+version));
      if(date)line.append(node("time",date));
      const list=node("ul");
      for(const item of items)list.append(node("li",item));
      parent.append(line,list);
    }
    box.replaceChildren();
    if(offer){
      const items=(offer.notes||"").split(/\r?\n/).map(s=>s.trim().replace(/^[-•*]\s+/,"")).filter(Boolean);
      entry(box,"新版 ",{version:offer.version,items:items.length?items:["此版本未附更新说明。"]});
    }else if(current)entry(box,"当前版本 ",current);
    const more=node("details");
    const label=offer?"查看当前及历史版本":"查看历史版本";
    const toggle=node("summary",label);
    more.ontoggle=()=>{toggle.textContent=more.open?"收起版本记录":label};
    more.append(toggle);
    if(offer&&current)entry(more,"当前版本 ",current);
    for(const old of older)entry(more,"",old);
    if(more.childElementCount>1)box.append(more);
    box.scrollTop=0;
  }
  function show(message,{detail,hint,button,action,working=false,lock=false,percent}={}){
    locked=lock;
    $("updateLogin").hidden=true;
    $("updateTitle").textContent="检查更新";
    $("updateCurrent").textContent=detail||current();
    $("updateStatus").textContent=message;
    $("updateHint").textContent=hint||"";
    if(!$("updateNotes").childElementCount)renderNotes();
    progress.hidden=!working&&!lock;
    if(percent!=null)progress.value=percent;
    else progress.removeAttribute("value");
    run=action;
    next.hidden=!action;next.disabled=false;next.textContent=button||"重新检查";
    later.hidden=lock;later.textContent=working?"取消":action?"稍后再说":"完成";
    $("updateClose").disabled=lock;
    server.hidden=!!(working||lock||config.remote||state.cloud||state.active||state.saved);
    server.textContent=config.pairedServer?"断开服务器":"连接已有自建服务器";
  }
  function fail(e,prefix=""){
    accepted=null;
    show(prefix+e.message,{action:open,hint:"重新检查会核对实际版本，已完成的部分不会重复安装。"});
  }
  function showProgress(message,lock=true){show(message,{lock,working:true,hint:"正在核对版本和部署目标，请保持连接。"})}
  function send(op){bridge.postMessage("update:"+op)}
  function rank(v){
    const m=/^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-rc\.(\d{1,5}))?$/.exec(v);
    if(!m)return -1n;
    return [m[1],m[2],m[3],m[4]||100000].reduce((a,b)=>a*100001n+BigInt(b),0n);
  }
  const canUpgrade=(v,target)=>!v||rank(v)>=0n&&rank(v)<rank(target)&&(v.includes("-rc.")||!target.includes("-rc."));
  const cloudOps=()=>["cloudVersion","cloudUpgrade"];
  const cloudRead=()=>control(cloudOps()[0]);
  async function deploy(plan){
    showProgress("正在核对 Cloudflare 部署…");
    if(!state.cloud||!plan.snapshot||!!state.deployment?.legacy!==plan.legacy||state.deployment?.target!==plan.target)throw Error(messages.cloudChanged);
    let tools=await control("cloudInstall");
    while(["checking","installing"].includes(tools.phase)){
      if(tools.phase==="installing")showProgress("正在准备 Cloudflare 部署工具…");
      await new Promise(resolve=>setTimeout(resolve,600));
      tools=await control("cloudProgress");
    }
    if(tools.phase!=="ready")throw Error(messages[tools.reason]||messages.wrangler);
    const live=await cloudRead();
    if(live.target!==plan.target||live.snapshot!==plan.snapshot||live.build!==plan.version||live.blocked)throw Error(messages.cloudChanged);
    if(live.current===plan.version)return;
    if(live.revision!==plan.revision||live.current!==plan.current||plan.legacy&&!live.ticket||Date.now()>plan.until)throw Error(messages.cloudChanged);
    showProgress("正在升级并核对 Cloudflare 生产版本…");
    const result=await control(cloudOps()[1],{
      confirm:plan.target,revision:plan.revision,build:plan.version,snapshot:plan.snapshot,ticket:live.ticket
    });
    if(result.current!==plan.version||result.target!==plan.target)throw Error(messages.cloudVerify);
  }
  async function finish(plan){
    delete sessionStorage.updateResult;
    const prior=plan.version===config.version?label()+" "+config.version+" 已就绪。":"";
    try{
      if(plan.version!==config.version||!Number.isFinite(plan.until)||plan.until<Date.now()||plan.until>Date.now()+900000)throw Error(messages.cloudChanged);
      if(plan.cloud)await deploy(plan);
      if(plan.resume&&!state.running){
        if(!state.saved||state.active)throw Error(messages.changed);
        render(await control("resume"));
        if(!state.running)throw Error("未恢复本机收信。");
      }
      show(plan.cloud?"客户端与 Cloudflare 已更新，生产版本核对通过":plan.server?"客户端与自建服务器版本已核对":"更新成功，已重新连接",
        {detail:current(),hint:plan.resume?"本机收信已恢复。":"当前版本 "+plan.version});
    }catch(e){fail(e,prior)}
  }
  async function apply(plan){
    if(Date.now()>plan.until)throw Error("确认已过期，请重新检查。");
    if(plan.serverUpgrade){
      showProgress("正在更新自建服务器，完成后自动继续…");
      const done=await api("server-update",{op:"install",confirm:plan.version});
      if(done.current!==plan.version)throw Error(messages.serverMismatch);
      config.pairedServer=false;
      plan.serverDone=true;
    }
    if(!plan.install)return finish(plan);
    if(Date.now()>plan.until)throw Error("确认已过期，请重新检查。");
    showProgress("正在重启并切换到已验证的版本…");
    if(desktop()){accepted=plan;send("install:"+JSON.stringify(plan));return}
    const done=await api("updates",{op:"install",confirm:plan.version,consent:true,plan});
    if(!/^[a-f0-9]{64}$/.test(done.ticket))throw Error(messages.releaseInvalid);
    sessionStorage.updateResult=done.rollback?"rollback":plan.version;
    location.replace("/#"+done.ticket);
    location.reload();
  }
  async function commit(plan){
    accepted=plan;
    try{
      showProgress("正在核对更新范围…");
      const fresh=await control("status");
      if(fresh.active&&!fresh.persist)throw Error(messages.releaseTemporary);
      if(!!fresh.cloud!==!!plan.hasCloud||fresh.runId!==plan.runId||!!fresh.running!==plan.running)throw Error(messages.changed);
      if(plan.hasCloud&&fresh.deployment?.target!==plan.target)throw Error(messages.cloudChanged);
      if(desktop()&&plan.install&&!plan.cached){
        show("正在下载并验证客户端…",{working:true});
        send("download");
      }else await apply(plan);
    }catch(e){fail(e,plan.serverDone?"服务器已更新。":"")}
  }
  function authorize(){
    showProgress("正在读取本机 GitHub 登录…",false);
    send("authorize");
  }
  async function review(result,id){
    const install=["available","ready"].includes(result.phase);
    const version=install?result.version:config.version;
    const plan={version,install,running:!!state.running,cached:result.phase==="ready",hasCloud:!!state.cloud,runId:state.runId,
      resume:!!(desktop()&&state.running&&state.persist&&install),until:Date.now()+900000};
    if(install&&!canUpgrade(config.version,version))throw Error(messages.releaseInvalid);
    if(install)renderNotes(result);
    let detail=label()+"  "+config.version+(install?" → "+version:"");
    let hint=result.phase==="error"?result.message:"";
    if(!config.remote&&(state.active||state.saved))detail+="\n本机机器人 · 随客户端更新";
    if(state.cloud){
      showProgress("正在读取 Cloudflare 生产版本…",false);
      const live=await cloudRead();
      if(id!==seq)return;
      if(!live.target||live.target!==state.deployment?.target||!live.snapshot||!live.revision||live.build!==config.version)throw Error(messages.cloudChanged);
      const cloud=live.current!==version&&canUpgrade(live.current,version);
      Object.assign(plan,{target:live.target,revision:live.revision,current:live.current,snapshot:live.snapshot,legacy:!!state.deployment.legacy,cloud});
      detail+="\nCloudflare  "+live.target+"\n"+(live.current||"未标记版本")+(cloud?" → "+version:live.current===version?" · 已同步":" · 保留现有版本");
      if(cloud)hint+=(hint?"\n":"")+(install?"程序将自动重启并继续升级":"使用当前客户端内置代码升级")+"此 Worker。保留配置、绑定和数据，收信可能短暂停顿。";
      else if(live.current!==version)hint+=" 不降级，也不会把稳定版切换到测试版。";
    }else if(config.pairedServer){
      showProgress("正在通过 SSH 核对服务器版本…",false);
      let remote;
      try{remote=await api("server-update",{op:"check"})}catch(e){
        if(id!==seq)return;
        show("服务器 · "+e.message,{hint:hint||"请检查 SSH 授权和服务器的更新权限。",action:open});
        $("updateLogin").hidden=!result.authorize;return;
      }
      if(id!==seq)return;
      plan.server=true;
      if(remote.current!==version&&remote.version!==version){
        if(result.authorize)return show(result.message,{detail,button:"使用本机 GitHub 登录",action:authorize});
        throw Error(messages.serverMismatch);
      }
      plan.serverUpgrade=remote.current!==version;
      detail+="\n自建服务器  "+remote.current+(plan.serverUpgrade?" → "+version:" · 已同步");
      hint+=" 服务器由已授权的 SSH 连接管理。更新期间保持连接，收信可能短暂停顿。";
    }
    const change=install||plan.cloud||plan.serverUpgrade;
    if(install&&state.background)throw Error(messages.otherRunning);
    if(change&&state.active&&!state.persist)throw Error(messages.releaseTemporary);
    if(install&&!plan.cloud)hint+=(hint?"\n":"")+(desktop()?"更新后自动重启，未保存的输入会丢失。":"更新后自动重载。")+(plan.resume?"将恢复本机收信。":"");
    const both=install&&(plan.cloud||plan.serverUpgrade);
    if(result.authorize)hint+="\n本机 Git 登录可能拥有更广权限，凭据仅在本次运行中用于读取更新。";
    const button=both?"一键更新":plan.cloud?"更新 Cloudflare":plan.serverUpgrade?"更新服务器":desktop()?"立即更新":"更新并重载";
    if(install&&plan.cloud)hint+=" 未保存的输入会丢失。";
    if(!change&&result.phase==="error"){
      return show(result.message,{detail,button:result.authorize?"使用本机 GitHub 登录":"重新检查",action:result.authorize?authorize:open,
        hint:result.authorize?"已有 Git 登录可能拥有更广权限。仅本次运行用于读取更新，不会把凭据传给机器人或服务器。":""});
    }
    show(change?(install?"可更新至 "+version:"机器人有可用更新"):result.phase==="error"?result.message:"已是当前通道的最新版本",
      {detail,button,action:change?()=>commit(plan):null,hint});
    $("updateLogin").hidden=!result.authorize;
  }

  async function present(result){
    const id=seq;
    try{await review(result,id)}
    catch(e){
      if(id!==seq)return;
      if(state.cloud){
        show(e.message,{button:"核对部署",hint:"先核对原账号和部署工具，再重试更新。未修改机器人。",
          action:()=>{dialog.close();channel="wechat";document.querySelector("[data-view=cloud]").click()}});
        $("updateLogin").hidden=!result.authorize;
        return;
      }
      fail(e);
    }
  }
  function offer(result){
    if(!dialog.open)return;
    if(result.phase==="checking")return;
    if(result.phase==="downloading"){
      show("正在下载并验证 "+result.version+" · "+result.percent+"%",{working:true,percent:result.percent});return;
    }
    if(result.phase==="installing")return showProgress("正在重启 Alex…");
    if(accepted){
      const plan=accepted;accepted=null;
      if(result.phase==="ready"&&result.version===plan.version&&!plan.cached){
        plan.cached=true;
        apply(plan).catch(e=>fail(e,plan.serverDone?"服务器已更新。":""));return;
      }
      return fail(Error(result.message||messages.releaseInvalid),plan.serverDone?"服务器已更新。":"");
    }
    present(result);
  }
  function receive(result){
    waiting=false;
    if(auto){
      auto=false;
      if(["available","ready"].includes(result.phase)){
        pending=result;
        const timer=setInterval(()=>{if(!pending)clearInterval(timer);else announce()},600);
        announce();
      }
      return;
    }
    offer(result);
  }
  function announce(){
    if(!pending||document.querySelector("dialog[open]")||document.hidden||working||busy)return;
    const result=pending;pending=null;
    dialog.showModal();offer(result);
  }
  function check(){
    if(waiting)return;
    waiting=true;
    const id=seq;
    if(desktop())return send("check");
    api("updates",{op:"check"}).then(result=>{
      if(seq===id)receive({...result,phase:result.version?"available":"current"});
    }).catch(e=>{if(seq===id)receive({phase:"error",message:e.message})});
  }
  function open(){
    if(!config||locked)return;
    auto=false;pending=null;accepted=null;
    renderNotes();
    if(!dialog.open)dialog.showModal();
    const previous=sessionStorage.updateResult;
    if(previous){
      delete sessionStorage.updateResult;
      return show(previous===config.version?"更新成功，已重新连接":"未能启用新版，已恢复原版本");
    }
    if(config.remote&&bridge&&config.canReturn){
      showProgress("正在返回客户端检查两端版本…",false);
      bridge.postMessage("return-for-updates");
      const id=seq;
      setTimeout(()=>{if(id===seq&&dialog.open)show("连接已过期，请从本机重新连接服务器。")},7000);
      return;
    }
    if(working||busy)return fail(Error(messages.updateBusy));
    showProgress("正在检查更新…",false);
    check();
  }
  function launch(){
    if(!initialized||seq||dialog.open)return;
    if(config.plan||resuming){
      const plan=config.plan||resuming;
      resuming=config.plan=null;
      seq++;dialog.showModal();finish(plan);return;
    }
    if(config.pairedServer){if(!waiting)open();return}
    if((config.sourceUpdates||started&&desktop())&&!auto&&!waiting&&!pending){
      if(config.remote&&bridge&&config.canReturn)return;
      auto=true;check();
    }
  }
  bridge?.addEventListener("message",({data})=>{
    if(data==="desktop-start"){if(!started){started=true;launch()}return}
    if(data?.kind==="update-resume"&&!config?.remote){
      try{resuming=JSON.parse(data.plan);launch()}catch{}
      return;
    }
    if(data?.kind==="desktop-update"&&config&&!config.remote){
      if(data.phase==="checking")return;
      if(data.phase==="error"&&accepted?.serverDone)config.pairedServer=false;
      receive(data);
    }
  });
  window.addEventListener("alex-ready",()=>{initialized=true;launch()},{once:true});
  window.addEventListener("server-connected",()=>{config.pairedServer=true;open()});
  document.addEventListener("close",()=>setTimeout(announce,0),true);
  document.addEventListener("visibilitychange",announce);
  $("openUpdate").onclick=open;
  $("updateLogin").onclick=authorize;
  server.onclick=async()=>{
    if(config.pairedServer){
      await api("server-update",{op:"disconnect"}).catch(()=>{});
      config.pairedServer=false;open();return;
    }
    dialog.close();updateLink=true;channel="update";hostPage(1);
  };
  dialog.oncancel=e=>{if(locked)e.preventDefault()};
  dialog.onclose=()=>{seq++;accepted=pending=null;waiting=auto=false;if(desktop())send("cancel")};
  $("updateClose").onclick=later.onclick=()=>{if(!locked)dialog.close()};
  next.onclick=()=>{if(!run||locked||next.disabled)return;next.disabled=true;run()};
})();

// Keep only a timestamp and counts on the running bot's home screen. Never send results to a chat.
let checkDecision="",initialInputs={},supplement;
function resetCheckDecision(){checkDecision="";initialInputs={};supplement=null}
async function checkFingerprint(fields=[action,readProvider(),mediaDraft()]){
  const raw=JSON.stringify(fields);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw)))).join(".");
}
async function reviewedSetup(){return checkDecision&&checkDecision===await checkFingerprint()}
// Only after choosing a repair. Never cache credentials, media or model responses.
async function prepareSupplement(current,data){
  const previous=supplement;
  supplement=null;
  for(const r of current.rows){
    if(r.mode!=="test")continue;
    r.signature=await checkFingerprint([config.bot,action,r.key,data.credentials,r.model,
      data.services?.[r.key],r.voice,data.extras?.workersAI]);
    if(previous?.until>Date.now()&&previous.passed.includes(r.signature))r.reused=true;
  }
  if(current.rows.every(r=>r.mode!=="test"||r.reused)){
    for(const r of current.rows)r.reused=false;
  }
}
for(const el of [$("provider"),$("setupMedia")]){
  el.addEventListener("input",()=>{
    if(!checkDecision)return;
    resetCheckDecision();
    $("checkHint").textContent="配置已更改，请重新核对功能。首次接入前会再次提示自检。";
  });
}
let showSetupChecks;
;(()=>{
  const dialog=$("checks"),rows=$("checkRows"),channels=$("checkChannels"),commands=$("checkCommands");
  const labels={chat:"文字聊天",speech:"语音合成",image:"AI 生图",audio:"原声听音",vision:"看图",pdf:"PDF 生词识别"};
  const samples={chat:"一条 Hi",speech:"一句 Good morning!",image:"一张白底红苹果图片的生成请求（1024 × 1024）",
    audio:"一秒合成提示音",vision:"一张纯色方块图",pdf:"一页仅含一个英文单词的测试 PDF"};
  const passed={chat:"收到有效文字回复。",vision:"正确识别了图片颜色。",audio:"正确识别了提示音数量。口语评价仍需用英语录音体验。",
    pdf:"正确提取了样例单词。",image:"已返回可识别的图片格式。",speech:"MP3 已解码并转成语音气泡格式。"};
  const modes={skipped:"已跳过",unsupported:"需修改",missing:"未配置",disabled:"已关闭",unknown:"需核对",test:"待实测",remote:"待云端验证",passed:"实测通过",failed:"实测失败",uncertain:"结果待确认"};
  const channelNames={pair:"等待配对",missing:"未接入",stopped:"已停收",retry:"正在重试",polling:"正在收信",online:"已连接",connecting:"连接中"};
  const missing={speech:"填写支持语音合成的朗读模型或独立服务。听懂录音和生成语音需要分别验证。",
    image:"填写支持图片生成的模型或独立服务。看图通过也需单独验证生图。",
    audio:"请连接独立听音服务。",pdf:"可配置 PDF 提取服务，或直接粘贴生词。"};
  const faults={speechEncoding:"已收到音频，但无法解码或转为语音气泡。请确认服务返回有效 MP3。",400:"请检查模型、请求格式和音色等选项。",413:"服务商不接受该大小的测试文件。",500:messages.probeServer,
    timeout:"等待超时，服务商可能已计费，没有自动重试。",network:messages.probeNetwork};
  let scope,epoch=0,report,working=false;
  const all=$("checkAll"),summary=$("checkSummary"),use=$("useChecks");
  function item(tag,text){
    const e=document.createElement(tag);
    e.textContent=text;
    return e;
  }
  function release(){
    epoch++;
    for(const audio of rows.querySelectorAll("audio")){audio.pause();audio.removeAttribute("src");audio.load()}
    if(report?.ticket)control("closeChecks",{ticket:report.ticket}).catch(()=>{});
    report=null;
  }
  function lock(value){
    working=value;
    all.disabled=use.disabled=$("onlyText").disabled=$("checkSettings").disabled=value;
    for(const b of rows.querySelectorAll("button"))b.disabled=value;
  }
  function configureFeature(key){
    const independent=report?.plan||report?.rows.find(r=>r.key===key)?.independent;
    if(report?.first&&report.done&&key){
      supplement={until:report.until,passed:report.rows.filter(r=>r.outcome==="passed").map(r=>r.signature)};
      $("checkHint").textContent="补配后请重新检测。5 分钟内可复用本次未变更的通过项。";
    }
    dialog.close();
    if(scope==="saved")return $("toggle").click();
    if(scope==="cloud"&&state.deployment?.linked){
      installationView=false;render(state);
      if(space.hidden)$("private").click();
      else space.contentDocument?.getElementById("settings")?.click();
      return;
    }
    if(scope==="home"){
      if(connected)return $("disconnect").focus();
      const target=$("trialAPI").hidden?$("trialPlan").querySelector(".byPlan"):
        !endpoint()?$("base"):!$("key").value?$("key"):!$("agree").checked?$("agree"):$("model");
      target.focus();target.scrollIntoView({block:"nearest"});return;
    }
    if(!box.open)$("prefs").click();
    if(!box.open||$("configure").hidden)return;
    if(!key)key="chat";
    if(independent&&key!=="chat"){
      $("independent").open=true;
      const row=$("serviceRows").querySelector('[data-kind="'+key+'"]');
      row.open=true;
      row.querySelector("input").focus();
    }else if(key!=="chat"&&!$("mediaOptions").hidden){
      $("mediaOptions").open=true;
      $(key+"Model").focus();
    }else if(!$("provider").hidden){
      if(!$("setupAPI").hidden)$("service").focus();
      else $("setupPlan").querySelector("button:not([hidden])")?.focus();
    }else if(key==="chat")$("switchModel").focus();
  }
  function describe(r){
    if(r.mode==="unsupported")return "内置 Workers AI 仅支持 "+(r.key==="speech"?"@cf/deepgram/aura-2-en":"@cf/black-forest-labs/flux-1-schnell")+"。";
    if(r.mode==="missing")return report.plan&&r.key!=="chat"?"当前账号接入需要另配独立服务。":missing[r.key]||"请先配置模型。";
    if(r.mode==="disabled")return "当前部署已关闭此功能。";
    if(r.mode==="unknown")return "云端有未公开的模型或服务配置，无法确认启用状态。请核对部署设置。";
    if(r.defaultModel)return ["Workers AI 默认模型",r.key==="speech"?"Aura 2":"FLUX.1 Schnell",r.model,r.voice].filter(Boolean).join(" · ");
    return [report.candidates?.includes(r.key)||r.reusesMain?"尝试复用主模型":r.independent?"独立服务":"",r.host,r.model,r.voice].filter(Boolean).join(" · ");
  }
  function offerFix(r){
    if(scope==="home"||report.linked||r.fix)return;
    const fix=item("button",r.key==="chat"?"修改模型":"去配置");
    fix.type="button";
    fix.setAttribute("aria-label",fix.textContent+" · "+labels[r.key]);
    fix.disabled=working;
    fix.onclick=()=>configureFeature(r.key);
    r.fix=fix;
    r.row.append(fix);
  }
  function inputChoices(){
    const list=$("permissionList");
    list.replaceChildren();
    for(const [key,label] of [["vision","看图"],["audio","听原声"]]){
      const r=report.rows.find(row=>row.key===key);
      if(r?.outcome!=="passed")continue;
      const field=item("label",""),input=item("input",""),info=item("div",label);
      input.type="checkbox";input.id="enable-"+key;
      info.append(item("small",[r.host,r.model].filter(Boolean).join(" · ")));
      field.append(input,info);list.append(field);
    }
    $("checkChoices").hidden=!list.childElementCount;
  }
  function feature(r){
    const row=item("div",""),info=item("div",""),tag=item("span",modes[r.mode]),result=item("small","");
    row.className="checkRow";row.dataset.check=r.key;
    tag.dataset.mode=r.mode;
    info.append(item("strong",labels[r.key]),tag,item("small",describe(r)),result);
    row.append(info);rows.append(row);
    r.row=row;r.result=result;
    if(["missing","unsupported","disabled"].includes(r.mode))offerFix(r);
    if(r.mode!=="test")return;
    result.setAttribute("role","status");
    result.textContent="样例 · "+samples[r.key];
    r.update=(mode,text)=>{
      tag.textContent=mode==="pending"?"检测中":modes[mode];
      tag.dataset.mode=mode;result.textContent=text;
      r.outcome=mode;
      if(["failed","uncertain"].includes(mode))offerFix(r);
    };
  }
  async function runAll(){
    if(working||!report)return;
    const view=epoch,tests=report.rows.filter(r=>r.mode==="test"&&!r.reused);
    if(Date.now()>=report.until){
      summary.textContent=messages.checkExpired;all.hidden=true;return;
    }
    lock(true);
    all.textContent="检测中…";
    $("checkBody").scrollTop=0;
    try{
      for(const [index,r] of tests.entries()){
        if(view!==epoch||!dialog.open)return;
        if(r.key!=="chat"&&report.rows.find(row=>row.key==="chat")?.outcome==="failed"&&report.first){
          r.update("skipped","先修复文字聊天，再检测其他能力。");
          continue;
        }
        summary.textContent="正在检测 "+(index+1)+" / "+tests.length+" · "+labels[r.key]+"。关闭会停止后续请求，当前请求可能已计费。";
        r.update("pending","正在等待服务商返回结果…");
        const v=await control("probeFeature",{ticket:report.ticket,key:r.key,consent:true});
        if(view!==epoch)return;
        r.update(v.mode,v.mode==="failed"?(v.status?"HTTP "+v.status+" · ":"")+
          (errors[v.status]||faults[v.status]||messages[v.issue]||faults[v.issue]||"响应格式无法使用，请核对服务接口和模型。"):
          v.mode==="uncertain"?"服务有响应，但未准确识别样例。请核对输入能力。":
          passed[r.key]+" "+[v.format,v.duration&&v.duration/1000+" 秒",v.ms+" ms"].filter(Boolean).join(" · "));
        if(r.key==="speech"&&v.mode==="passed"){
          const result=r.result;
          if(v.sample){
            const audio=item("audio","");audio.controls=true;audio.preload="metadata";
            audio.setAttribute("aria-label","试听本次合成的 Good morning");
            audio.src="data:audio/mpeg;base64,"+v.sample;
            audio.onerror=()=>{if(audio.hasAttribute("src"))result.textContent+=" 当前设备无法播放样音。"};
            result.after(audio,item("small","试听本次样音 · 不会再次调用模型或发给联系人。"));
          }else result.textContent+=" 样音较大，未传回试听。";
        }
      }
      const attempted=tests.filter(r=>r.outcome!=="skipped");
      const count=attempted.filter(r=>r.outcome==="passed").length;
      const reused=report.rows.filter(r=>r.reused).length;
      const bad=report.rows.filter(r=>r.key!=="chat"&&r.outcome!=="passed"&&r.mode!=="remote");
      const chat=report.rows.find(r=>r.key==="chat");
      summary.textContent=(reused?"沿用 "+reused+" 项，另有 ":"")+count+" / "+attempted.length+" 项实测通过。"+(chat?.outcome!=="passed"?"请先核对聊天模型。":
        bad.length?"可为"+bad.map(r=>labels[r.key]).join("、")+"补配服务。":"");
      if(scope==="live"&&report.runId&&report.running){
        const at=new Date().toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"});
        const skipped=report.rows.length-attempted.length;
        lastLiveCheck={bot:config.bot,runId:report.runId,partial:count!==attempted.length,
          label:"上次实测 "+at+" · "+count+"/"+attempted.length+" 通过"+(skipped?" · "+skipped+" 项未测":"")};
        renderCheckDigest();
      }
      if(report.first){
        report.done=chat?.outcome==="passed";
        use.hidden=!report.done;
        $("onlyText").hidden=!report.done;
        use.textContent="采用通过项";
        if(report.done){
          inputChoices();
          const outputs=report.rows.filter(r=>["speech","image","pdf"].includes(r.key)&&r.outcome==="passed");
          if(outputs.length)summary.textContent+="采用后开启"+outputs.map(r=>labels[r.key]).join("、")+"。";

          if(action==="cloudQR"&&$("initialAI").checked)summary.textContent+="保留 Workers AI，未配置 PDF 模型时由云端提取，需部署后验证。";
        }else summary.textContent="文字聊天未通过，已停止后续检测。请核对模型或授权。";
      }else summary.textContent+="现有配置未改动。";
      if(scope!=="home")$("checkSettings").textContent=chat?.outcome!=="passed"?"修改模型":bad.length?"补配模型":"修改配置";
      $("checkBody").scrollTop=0;
    }catch(e){
      if(view===epoch){
        for(const r of tests)if(r.outcome==="pending")r.update("uncertain","未能确认检测结果。");
        summary.textContent=e.message+" 请关闭后重新打开自检。";
      }
    }finally{
      if(view===epoch){lock(false);all.hidden=true;all.textContent="一键检测"}
    }
  }
  // Only an explicit first-run decision writes to the form. Live checks are read-only.
  use.onclick=()=>adopt(false);
  $("onlyText").onclick=()=>adopt(true);
  async function adopt(textOnly){
    if(!report?.first||working)return;
    const view=epoch;
    lock(true);
    try{
      if(report.form!==await checkFingerprint()||Date.now()>=report.until)throw Error(messages.checkExpired);
      if(view!==epoch)return;
      const apply=report.done&&!textOnly;
      for(const r of report.rows){
        if(r.key==="chat")continue;
        if(apply&&(r.outcome==="passed"||r.mode==="remote"&&!report.candidates.includes(r.key))){
          if(report.candidates.includes(r.key))$(r.key+"Model").value=r.model;
          continue;
        }
        $(r.key+"Model").value="";
        const group=$("serviceRows").querySelector('[data-kind="'+r.key+'"]');
        for(const input of group.querySelectorAll("input")){
          if(input.type==="checkbox")input.checked=false;
          else input.value="";
        }
      }
      if(!apply||report.rows.find(r=>r.key==="speech").outcome!=="passed"&&!$("speechModel").value)$("voice").value="";
      if(!apply)$("initialAI").checked=false;
      const fingerprint=await checkFingerprint();
      if(view!==epoch)return;
      checkDecision=fingerprint;
      initialInputs={initialVision:!!(apply&&$("enable-vision")?.checked),
        initialAudio:!!(apply&&$("enable-audio")?.checked)};
      const enabled=apply?report.rows.filter(r=>r.key!=="chat"&&r.outcome==="passed"&&
        (r.key==="vision"?initialInputs.initialVision:r.key==="audio"?initialInputs.initialAudio:true)):[];
      const cloud=apply&&action==="cloudQR"&&$("initialAI").checked;
      $("checkHint").textContent=(enabled.length?"将开启"+enabled.map(r=>labels[r.key]).join("、")+"。":
        cloud?"已选择文字聊天。":"仅开启文字聊天。")+(cloud?"保留 Workers AI，部署后验证。":"")+"请核对后继续接入。";
      dialog.close();
      $("bind").focus();
    }catch(e){summary.textContent=e.message}
    finally{if(view===epoch)lock(false)}
  }
  function draw(){
    const cloud=report.cloud;
    $("checkIntro").textContent=cloud?"Cloudflare · "+report.target+(report.linked?"。已重新核对生产版本和资源绑定，以下为云端配置。请在私聊验证实际收发。":"。已核对安装标记与凭据名称。以下为本机保存的部署设置，无法读取云端密钥或确认收发。"):
      (report.remote?"自有服务器":action==="cloudQR"&&scope==="draft"?"部署前 · 在本机测试":"本机")+
      (scope==="home"?" · 仅检测首页试聊模型。":scope==="draft"?" · 当前表单，尚未应用。":" · 当前运行配置。")+" 样例不含个人文件或私聊，不向微信或 QQ 发消息。";
    const total=report.rows.filter(r=>r.mode==="test"&&!r.reused).length;
    const reused=report.rows.filter(r=>r.reused).length;
    all.hidden=!total;
    use.hidden=!report.first;
    use.textContent="仅用文字";
    $("checkSettings").textContent=report.linked?"机器人设置":scope==="home"?(connected?"返回试聊":"修改模型"):"修改配置";
    if(scope==="live"&&!$("checkDigest").hidden)$("checkIntro").textContent+=" "+$("checkDigest").textContent+"。";
    if(total)summary.textContent=(reused?"复用 "+reused+" 项通过结果。":"")+"点击「一键检测」即同意向上方服务发送 "+total+" 个样例，可能计费或消耗套餐额度。"+(report.first?"仅用文字会关闭可选媒体服务。":"");
    for(const r of report.rows){
      feature(r);
      if(r.reused)r.update("passed","沿用本次配置的通过结果，不再发送样例。");
    }
    channels.append(item("h3","聊天通道与功能开关"));
    if(cloud)channels.append(item("small","微信已配置 · QQ "+(report.qq?"已配置":"未配置")+" · 私人网页"+(report.web?"已设置":"未设置")+"。在日常管理中核对当前开关。"));
    else if(!report.channels.length)channels.append(item("small","尚未接入平台。首次接入可选择开启通过检测的看图和听原声。记忆与问候默认关闭。"));
    else for(const c of report.channels){
      const row=item("div",""),info=item("div","");row.className="checkRow";
      info.append(item("strong",c.name),item("span",channelNames[c.mode]));
      if("audio" in c){
        const policy={manual:"按要求朗读",replies:"语音消息可触发朗读",auto:"可主动朗读"};
        info.append(item("small","发语音 · "+(c.note?"优先 QQ 气泡":"MP3 文件")+" · "+(policy[c.speech]||policy.manual)));
        if(c.lastSpeech){
          const stage={disabled:"请在运行设置配置语音合成",synthesis:"合成失败，请检测朗读模型和音色",encode:"转码失败，可改用 MP3",upload:"音频上传失败，请检查平台连接",uploaded:"上传成功，待确认发送",rejected:"平台拒收，请检查绑定和回复窗口",unconfirmed:"发送未确认，请先查看手机",submitted:"已提交平台，请在手机确认",bubble:"已提交微信气泡，手机可能不显示","fallback-encode":"气泡转码失败，已提交 MP3","fallback-upload":"气泡上传失败，已提交 MP3","fallback-rejected":"气泡被拒，已提交 MP3"};
          info.append(item("small","最近一次 · "+new Date(c.lastSpeech.at).toLocaleTimeString()+" · "+stage[c.lastSpeech.stage]));
        }
        const flags={audio:"听原声",vision:"看图",memory:"记忆",learning:"自动学习",stickers:"表情",morning:"早安",evening:"晚安"};
        for(const value of [true,false]){
          const entries=Object.keys(flags).filter(k=>c[k]===value).map(k=>flags[k]);
          if(entries.length)info.append(item("small",(value?"已开启 · ":"已关闭 · ")+entries.join("、")));
        }
      }
      row.append(info);channels.append(row);
    }
    if(!cloud&&report.channels.length)channels.append(item("small","在日常管理的设置中调整开关。听原声只影响收到的录音，发送语音需要语音合成。"));
    if(!cloud&&!report.channels.length)return;
    commands.append(item("h3","在已绑定的私聊里验证收发"),item("small","生成通过后仍需在手机确认送达。微信默认发 MP3，原生气泡可能无法显示。QQ 可发语音气泡。复制不会自动发送，朗读和生图可能再次计费。"));
    for(const cmd of ["/status","Read this aloud: Good morning!","Draw a red apple"])commands.append(commandCopy(cmd));
  }
  async function refreshChecks(){
    if(working)return;
    release();
    const view=epoch;
    rows.replaceChildren();channels.replaceChildren();commands.replaceChildren();
    $("checkChoices").hidden=true;$("permissionList").replaceChildren();
    all.hidden=use.hidden=$("onlyText").hidden=true;all.textContent="一键检测";summary.textContent="";
    $("checkSettings").textContent="修改配置";
    $("checkBody").scrollTop=0;
    $("checkIntro").textContent=scope==="cloud"?"正在核对 Cloudflare 部署…":"正在检查当前配置…";
    lock(true);
    try{
      if(scope==="saved"){
        $("checkIntro").textContent="检测到已保存的机器人。恢复运行后可查看实际配置和平台状态，恢复不会自动发起模型检测。";
        $("checkSettings").textContent="恢复运行";
        return;
      }
      const data={scope};
      if(scope==="home"){
        $("checkSettings").textContent=connected?"返回试聊":"填写模型";
        data.tryMain=true;
        if(connected)data.trial=true;
        else{
          try{
            data.credentials=credentials();
            if(!data.credentials.model)throw Error("请选择聊天模型。");
          }catch(e){
            $("checkIntro").textContent="还没有接入机器人。可先填写首页「模型试聊」里的服务信息，或在微信、QQ 接入向导里完成自检。";
            summary.textContent=e.message;
            for(const label of Object.values(labels)){
              const line=item("div","");line.className="checkRow";
              line.append(item("strong",label),item("small","待选择模型"));rows.append(line);
            }
            return;
          }
        }
      }
      if(scope==="draft"){
        if(!$("provider").hidden){
          data.credentials=readProvider();
          if(!data.credentials.model)throw Error("请先选择聊天模型，再检查各项功能。");
        }
        Object.assign(data,mediaDraft(),{cloud:action==="cloudQR",tryMain:!state.active});
      }
      const form=scope==="draft"&&data.tryMain?await checkFingerprint():null;
      const until=Date.now()+300000;
      const current=await control("diagnose",data);
      current.until=until;
      if(view===epoch&&current.first){
        const prior=supplement;
        await prepareSupplement(current,data);
        if(current.rows.some(r=>r.reused)){
          current.until=prior.until;
        }
      }
      current.form=form;
      if(view!==epoch){
        if(current.ticket)control("closeChecks",{ticket:current.ticket}).catch(()=>{});
        return;
      }
      report=current;
      draw();
    }catch(e){if(view===epoch)$("checkIntro").textContent=e.message}
    finally{if(view===epoch)lock(false)}
  }
  function open(mode){
    scope=mode;
    if(mode==="draft"&&!state.active){
      checkDecision="";initialInputs={};
      $("checkHint").textContent="请在自检中确认接入的功能，也可仅用文字。";
    }
    dialog.showModal();
    refreshChecks();
  }
  $("openChecks").onclick=()=>open(state.cloud?"cloud":state.active?"live":state.saved?"saved":"home");
  showSetupChecks=()=>open(action==="cloudUpdate"?"cloud":"draft");
  $("setupChecks").onclick=showSetupChecks;
  $("checkSettings").onclick=()=>configureFeature(report?.rows.find(r=>["missing","unsupported","disabled"].includes(r.mode)||["failed","uncertain"].includes(r.outcome))?.key);
  all.onclick=runAll;
  $("checkClose").onclick=()=>dialog.close();
  dialog.onclose=()=>{release();lock(false);rows.replaceChildren();channels.replaceChildren();commands.replaceChildren();$("permissionList").replaceChildren();$("checkChoices").hidden=true};
})();

function openLife(bot,action){
  const title=managementName(bot.id,bot.label);
  const area=$("lifePanel");
  const cloud=!!bot.cloud,legacy=!!state.deployment?.legacy,linked=!!state.deployment?.linked;
  const host=cloud?"Cloudflare":config.remote?"自建服务器":"本机服务器";
  function el(tag,text,css){
    const e=document.createElement(tag);
    if(text)e.textContent=text;
    if(css)e.className=css;
    return e;
  }
  const request={from:bot.id,to:bot.id,action};
  const back=()=>openLife(bot);
  const target=el("div",null,"lifeTarget");
  target.append(el("strong",title),el("small",host+(cloud?" · "+bot.cloud:bot.saved?" · 常驻保存":" · 临时运行")));
  const details=el("section");
  area.replaceChildren(target,details);
  function button(label,fn,style="quiet"){
    const b=el("button",label,style);
    b.type="button";b.onclick=fn;details.append(b);
    return b;
  }
  const remove=cloud?"仅移除管理记录":"从管理列表移除";
  const destroy=cloud?"删除云端机器人":bot.saved?"删除机器人和数据":"结束临时机器人";
  const toggle=cloud?"核对云端启停状态":bot.running?"停止收信":"恢复收信";
  const scope=cloud?"此设备上的部署记录和设备登录凭据将被清除。云端继续保持原状态，日后可重新查找部署。":
    "停止收信，保留绑定、密钥和全部数据。可以在机器人管理中恢复。";
  const loss=cloud?"删除该 Worker 及其绑定配置。专属数据可能永久丢失。有域名、路由或共享引用时阻止删除。":
    (bot.saved?"清除此实例的模型凭据、设备授权、微信与 QQ 绑定、设置、聊天、附件、记忆、词库、任务及全部数据空间。":
      "清空这次运行的连接、设置和聊天数据。退出后无法恢复。")+(config.remote?"服务器程序和 SSH 登录保留。":"客户端保留。");
  const pause="收信和定时任务一起暂停，保留绑定与数据。进行中的消息可能仍会完成。";
  if(!action){
    show("lifePanel","停用与删除",()=>botPicker());
    function option(key,label,info){
      const b=button(label,()=>openLife(bot,key),key==="destroy"?"lifeWarn":"quiet");
      b.dataset.action=key;b.append(el("small",info));
    }
    if(!legacy)option("toggle",toggle,cloud?"先核对部署，确认后再暂停或恢复收信和定时任务。":bot.running?pause:"使用原有绑定启动。恢复时可能收到到期提醒。");
    if(cloud||bot.saved)option("remove",remove,scope);
    if(!cloud||!linked)option("destroy",destroy,loss);
    else details.append(el("small",legacy?"原个人 Worker 受保护。这里仅允许移除管理记录。":"重新关联的部署受保护。删除云端需要原安装记录。"));
    details.append(el("small","如需保留副本，请先在「备份与恢复」中下载加密备份。平台凭据需重新配置，附件按备份时的选择保留。"));
    return;
  }
  show("lifePanel","核对操作范围",back);
  const note=el("small","正在核对所选机器人…");
  details.append(note);
  const current=()=>box.open&&area.contains(details)&&!area.hidden;
  const retry=e=>{
    if(!current())return;
    note.textContent=e.message;details.replaceChildren(note);
    button("重新核对",()=>openLife(bot,action));
    button("返回选择",back);
  };
  api("bots",{op:"previewLife",...request}).then(v=>{
    if(!current())return;
    const deleting=action==="destroy";
    if(v.label!==bot.label){retry(Error(messages.lifeChanged));return}
    const label=deleting?destroy:action==="remove"?remove:v.stopped?"恢复收信":"停止收信";
    $("routeTitle").textContent=label;
    if(v.host)target.append(el("small","管理主机 · "+v.host));
    const channels=v.wx===null?"离线移除 · 不连接云端":[v.wx?"微信":"",v.qq?"QQ":""].filter(Boolean).join(" 和 ");
    target.append(el("small",[cloud?"账号尾号 "+(v.account||"未核对"):"实例尾号 "+v.target,channels].join(" · ")));
    note.textContent=deleting?loss:action==="remove"?scope:v.stopped?"恢复两端已配置的收信与定时任务。":pause;
    if(cloud&&action==="toggle")details.append(el("small","将创建并切换到仅变更启停标记的云端版本。"));
    if(deleting){
      if(v.hasLogin)details.append(el("small","将一并清除此机器人保存的 ChatGPT 登录信息。"));
      details.append(el("small","不会删除微信或 QQ 客户端的消息、平台账号或已下载的备份，也不会向其他人发送通知。"));
      details.append(el("strong","无法撤销。请先确认备份已妥善保存。","lifeWarn"));
    }
    const consent=el("label",null,"check"),accept=el("input");accept.type="checkbox";
    consent.append(accept,el("span","我已核对机器人和影响范围"+(deleting?"，确认永久删除":"")));
    details.append(consent);
    const field=el("input");
    if(deleting){
      field.type="text";field.autocomplete="off";field.maxLength=80;
      const prompt=el("label","输入「"+v.confirm+"」以确认");
      prompt.append(field);details.append(prompt);
    }
    const submit=button("确认"+label,async()=>{
      if(working||submit.disabled||!current())return;
      working=true;clearTimeout(watch);
      const controls=[...area.querySelectorAll("input,button"),$("close"),$("back")];
      for(const b of controls)b.disabled=true;
      submit.textContent="正在处理…";
      try{
        const result=await api("bots",{op:"confirmLife",...request,ticket:v.ticket,accept:accept.checked,confirm:field.value.trim()});
        const message=action==="remove"?(cloud?"已移除管理记录。云端未更改。":"已停止收信并移除。可在机器人管理中恢复。"):
          deleting?"已清理所选机器人。":result.stopped?"已停用，绑定和数据仍保留。":"已恢复收信和定时任务。";
        if(result.admin){
          lockSpace();sessionStorage.admin=result.admin;sessionStorage.lifeNotice=message;
          location.reload();return;
        }
        await refresh();
        details.replaceChildren(el("strong",message));button("完成",()=>box.close(),"primary");
      }catch(e){retry(e)}
      finally{for(const b of controls)b.disabled=false;working=false}
    },(deleting?"lifeWarn":"primary")+" lifeConfirm");
    const validate=()=>submit.disabled=!accept.checked||(deleting&&field.value.trim()!==v.confirm);
    accept.onchange=field.oninput=validate;validate();
    details.append(el("small","本次确认在 2 分钟内有效。"));
  }).catch(retry);
}
