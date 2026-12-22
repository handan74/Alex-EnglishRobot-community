import { copyControls } from "./copy-controls.js";
import { appearancePicker, themeHead } from "./theme.js";
import { historyPage } from "./history-page.js";
import { portrait } from "./assets/card-art.js";

const noCache = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const reject = status => new Response(null, { status, headers: noCache });

export async function profileRequest(request, env, desktop=false) {
  const url = new URL(request.url);
  if (!env.BINDING_ID || !env.OWNER || url.origin !== env.PROFILE_ORIGIN || url.protocol !== "https:" || url.search) return reject(404);
  if (request.method === "GET" && ["/", "/profile", "/profile/edit", "/history"].includes(url.pathname)) {
    const nonce = crypto.randomUUID();
    // A normal GET (including a chat preview) never redeems a credential.
    const activated = url.pathname === "/profile" && request.headers.get("Sec-Fetch-User") === "?1" &&
      request.headers.get("Sec-Fetch-Mode") === "navigate" && request.headers.get("Sec-Fetch-Dest") === "document" &&
      !request.headers.has("Purpose") && !request.headers.has("Sec-Purpose");
    return new Response(url.pathname==="/history"?historyPage(nonce,desktop):page(nonce, activated), { headers: { ...noCache, "Content-Type": "text/html; charset=utf-8",
      "X-Frame-Options": "DENY", "Strict-Transport-Security": "max-age=31536000",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; img-src data:; media-src data:; style-src 'nonce-" + nonce + "'; script-src 'nonce-" + nonce + "'"
    } });
  }
  const route = /^\/api\/(read|login|logout|save|delete|manage|word-file|backup-part)$/.exec(url.pathname);
  if (!route || request.method !== "POST") return reject(404);
  if (request.headers.get("Origin") !== url.origin || request.headers.get("Content-Type") !== "application/json") return reject(403);
  const cookies = request.headers.get("Cookie") || "";
  if (route[1] !== "login" && !cookies.includes("__Host-alex=")) return reject(401);
  const upload=route[1]==="word-file";
  const part=route[1]==="backup-part";
  const max = upload?5600000:part?800000:8192;
  if (!request.body || Number(request.headers.get("Content-Length")) > max) return reject(413);
  const reader = request.body.getReader();
  const buf = new Uint8Array(max);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > max) return reject(413);
    buf.set(value, size);
    size += value.length;
  }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(buf.subarray(0, size))); } catch { return reject(400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reject(400);
  const chat = env.CHAT.get(env.CHAT.idFromName("personal"));
  if(upload)body={op:"wordFile",file:body.file};
  if(part)body={op:"restorePart",id:body.id,index:body.index,part:body.part};
  return chat.fetch("https://internal/" + (upload||part?"manage":route[1]), {
    method: "POST", headers: { Cookie: cookies, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
}

function page(nonce, activated) {
  return String.raw`<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>我和 Alex · 私人空间</title>
<script nonce="${nonce}">
// Strip the fragment before rendering, never put it in a form, storage or GET.
function takeTicket() {
  if (location.pathname !== "/profile" || !location.hash) return;
  const fragment = location.hash.slice(1);
  history.replaceState(null, "", "/profile");
  return /^ALX1[0-9a-f]{48}$/.test(fragment) ? fragment : null;
}
let pendingTicket = takeTicket();
</script>
${themeHead(nonce)}
${copyControls(nonce)}
<style nonce="${nonce}">
*{box-sizing:border-box} [hidden]{display:none!important}
body{margin:0;background:var(--canvas);color:var(--ink);font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif}
main{width:min(100% - 32px,680px);margin:clamp(24px,6vh,72px) auto 40px}
main:has(#editor[hidden]){max-width:432px;margin-top:clamp(44px,13vh,160px)}
header,.row{display:flex;align-items:center;gap:12px}header{margin:0 4px 24px}
header img{width:62px;height:62px;border-radius:50%;border:3px solid var(--surface);box-shadow:0 2px 6px var(--shade)}
header strong{font:600 25px Georgia,serif;letter-spacing:-.6px}
header small{display:block;font-size:13px;color:var(--muted)}
button,input,textarea{font:inherit}
button{cursor:pointer;min-height:44px;padding:10px 19px;border-radius:12px;border:0;background:var(--accent);color:var(--on-accent);font-weight:600}
button:hover{filter:brightness(.92)}button:disabled{opacity:.55;cursor:wait}
.quiet{background:transparent;color:var(--muted);font-size:14px;padding:8px;margin-left:auto}
#remove{color:var(--danger);margin:0}
section{padding:clamp(20px,4vw,32px);background:var(--surface);border:1px solid var(--border);border-radius:22px;box-shadow:0 8px 32px var(--shade)}
h1{font-size:23px;line-height:1.4;margin:0 0 8px}
p,aside{color:var(--muted);font-size:14px;margin:8px 0 18px}
code{background:var(--soft);color:var(--soft-ink);border-radius:6px;padding:2px 6px;font-size:15px}
label{display:block;font-size:14px;font-weight:600;margin:16px 0 5px}
input,textarea{background:var(--field);color:var(--ink);border:1px solid var(--border);border-radius:11px;width:100%;padding:11px 13px;font-size:16px;display:block;line-height:1.5;resize:vertical}
input:focus,textarea:focus,button:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
::placeholder{color:var(--muted);font-size:14px}
#acceptLink{width:100%;margin-top:8px}
aside{margin:16px 8px 0;text-align:center;font-size:13px}
.grid{display:grid;grid-template-columns:2fr 3fr;gap:16px}
#access{background:var(--soft);padding:14px 16px;border-radius:14px;margin:18px 0 0}
#access label,#access p{margin:0}#access p,small{font-size:13px;color:var(--muted)}
input[type=checkbox]{width:20px;height:20px;accent-color:var(--accent);margin:0}
#editor .row:last-child{justify-content:space-between;margin-top:22px}
#status{color:var(--danger);background:var(--danger-bg);border-radius:12px;padding:12px 16px;font-size:14px;position:sticky;bottom:12px;box-shadow:0 4px 12px var(--shade);margin-top:12px}
#status:empty{display:none}#status.ok{color:var(--soft-ink);background:var(--soft)}
@media(max-width:480px){.grid{display:block}header img{width:52px;height:52px}h1{font-size:21px}}
#clearTitle{font-size:19px;margin:0}
#clearDialog .row{justify-content:flex-end;margin-top:20px}
#cancelClear{color:var(--ink);background:var(--field)}
#confirmClear{color:var(--danger);background:var(--danger-bg)}
#verifyCode{margin-top:6px}
</style>
<main>
<header><img alt="" src="data:image/jpeg;base64,${portrait}"><div><strong>Alex</strong><small>微信与 QQ · 共享资料</small></div><button class="quiet" id="logout" hidden>退出登录</button></header>
${appearancePicker}
<section id="quick" hidden>
<h1>登录私人空间</h1>
<p id="quickHint">请确认这是你刚刚在微信或 QQ 私聊里向 Alex 申请的链接。登录后，这台设备可查看聊天记录和资料。</p>
<button id="acceptLink" type="button">确认登录</button>
</section>
<div id="login">
<section><h1>打开我的私人空间</h1>
<p>在微信或已授权的 QQ 私聊里向 Alex 发送以下指令。</p>
<div class="command-copy"><code>/setting</code></div>
<p>点开 Alex 发来的链接即可登录。链接 5 分钟内有效，只能使用一次。重新申请会退出上次登录。</p>
</section>
<aside>仅限本人使用，请勿转发登录链接。</aside>
</div>
<form id="editor" hidden autocomplete="off">
<section><a href="/history">← 返回聊天记录</a><h1>希望 Alex 记住的事</h1>
<p>这些内容只是起点，随时可以补充。平常聊天时，Alex 也会逐渐记住你说过的事。自动学习不会改写你填写的资料。</p>
<div class="grid"><div><label for="nickname">怎么称呼你</label><input id="nickname" maxlength="40" placeholder="比如 Max"></div>
<div><label for="english">英语水平</label><input id="english" maxlength="80" placeholder="能日常交流，俚语还不太熟"></div></div>
<label for="interests">聊什么会让你开心</label><textarea id="interests" maxlength="200" rows="2" placeholder="公路骑行、独立音乐，最近在学做面包"></textarea>
<label for="style">喜欢怎样聊天</label><textarea id="style" maxlength="200" rows="2" placeholder="我吐槽时先听我说，等我问再给建议"></textarea>
<label for="about">关于你，还有什么想让 Alex 知道</label><textarea id="about" maxlength="320" rows="3" placeholder="比如生活习惯、长期目标、正在做的项目"></textarea>
<label for="recent">最近想聊的事</label><textarea id="recent" maxlength="300" rows="2" placeholder="比如明天有场面试，有点紧张"></textarea>
<small id="when"></small>
<div id="access"><label class="row"><input type="checkbox" id="shareQQ">同时给已绑定的 QQ 使用</label>
<p id="scope"></p></div>
<p>保存后，资料将存入 Cloudflare，聊天和看图时会发送给当前模型服务。请勿填写敏感信息。修改、清空资料或近况到期后，Alex 会移除可能引用旧资料的历史回复，保留你的发言和笔记。</p>
<div class="row"><button type="button" class="quiet" id="remove">清空资料</button><button id="save">保存资料</button></div>
</section><aside>登录有效期为 30 分钟。使用公共设备时请及时退出。</aside>
</form><div role="status" id="status" aria-live="polite"></div>
</main>
<dialog id="clearDialog" aria-labelledby="clearTitle" aria-describedby="clearHint">
<form method="dialog" autocomplete="off">
<h2 id="clearTitle">清空手填资料？</h2>
<p id="clearHint"></p>
<div id="verifyCommand" hidden></div>
<label id="verifyField" hidden>一次性验证码
<input id="verifyCode" data-private-code maxlength="20" placeholder="AX-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false"></label>
<div class="row"><button type="button" id="cancelClear" autofocus>取消</button><button value="confirm" id="confirmClear">继续验证</button></div>
</form>
</dialog>
<script nonce="${nonce}">
const el = id => document.getElementById(id);
const names = ["nickname","english","interests","style","about","recent"];
let revision, timer, busy = false;
function notify(text, ok = false) {
  el("status").className = ok ? "ok" : "";
  el("status").textContent = text;
}
const loginCommand=document.querySelector("#login code");
loginCommand.after(copyAction(loginCommand,"复制 /setting"));
const clearDialog=el("clearDialog");
el("cancelClear").onclick=()=>clearDialog.close();
function confirmClear(verify) {
  const code=el("verifyCode");
  code.value="";
  code.disabled=el("verifyField").hidden=el("verifyCommand").hidden=!verify;
  el("verifyCommand").replaceChildren(...(verify?[commandCopy("/verify")]:[]));
  code.required=verify;
  el("clearTitle").textContent=verify?"二次验证":"清空手填资料？";
  el("clearHint").textContent=verify
    ?"在微信或已授权的 QQ 私聊里向 Alex 发送以下指令，核对操作后，在 5 分钟内粘贴验证码。"
    :"清空会移除手填资料。建议先导出。";
  el("confirmClear").textContent=verify?"确认清空":"继续验证";
  clearDialog.returnValue="";
  return new Promise(resolve=>{
    clearDialog.onclose=()=>{
      const answer=clearDialog.returnValue==="confirm" && (verify?code.value.trim():true);
      code.value="";
      resolve(answer);
    };
    clearDialog.showModal();
    if(verify)code.focus();
  });
}
function lock() {
  pendingTicket = undefined;
  el("quick").hidden = true;
  if(clearDialog.open)clearDialog.close("cancel");
  clearTimeout(timer);
  el("editor").reset();
  el("editor").hidden = el("logout").hidden = true;
  el("login").hidden = false;
  el("when").textContent = "";
  revision = undefined;
}
function display(data) {
  if(location.pathname!=="/profile/edit"){location.replace("/history");return}
  revision = data.revision;
  names.forEach(k => el(k).value = data.fields[k] || "");
  el("when").textContent = (data.recentDate ? "记录于 " + data.recentDate + "。 " : "") + "按北京时间，14 天后这段话仍保留在这里，Alex 会停止把它当作近况。";
  el("access").hidden=!!data.single;
  el("shareQQ").disabled = !data.qqReady;
  el("shareQQ").checked = data.qqReady && data.shareQQ;
  el("scope").textContent = !data.qqReady ? "当前仅微信可用。QQ 绑定完成后可在这里开启。" : data.sharedMemory
    ? "勾选并保存后，绑定的 QQ 和微信都能获取登录链接和二次验证码，管理同一个私人空间。两端共用资料、长期笔记和对话记忆，每端滚动保留最近 200 条消息。长期存档单独开启，相关片段可交给模型。暂停或清除记忆会影响两端。取消勾选或清空资料会停止互通、退出 QQ 签发的登录，并切换到微信单独的存档。原共享存档会保留，重新授权同一绑定后可查看。"
    : "微信默认使用。取消勾选并保存后，QQ 将停止使用这份资料。";
  el("login").hidden = true;
  el("logout").hidden = el("editor").hidden = false;
  el("remove").hidden = !Object.keys(data.fields).length;
  clearTimeout(timer);
  timer = setTimeout(() => { lock(); notify("本次登录已到期，请重新获取登录链接。"); }, Math.max(0, data.expires - Date.now()));
}
async function api(action, body = {}) {
  const response = await fetch("/api/" + action, {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), cache:"no-store", redirect:"error"
  });
  if (!response.ok) throw response.status;
  return response.json();
}
async function run(action, body) {
  if (busy) return;
  busy = true;
  notify("");
  document.querySelectorAll("main button").forEach(b => b.disabled = true);
  try {
    if (action === "login") {
      await api("login", body);
      body = undefined;
      action = "read";
    }
    let data = await api(action, body);
    if(data.verify){
      if(el("editor").hidden)return;
      const code=await confirmClear(true);
      if(!code)return;
      data=await api(action,{...body,code});
    }
    if (data.revoked) { lock(); notify("QQ 授权已撤销，本次登录已退出。请使用微信重新登录。", true); return; }
    if (action === "logout") { lock(); notify("已退出登录。", true); return; }
    display(data);
    if (action === "save") notify(data.single?"已保存，所有已绑定平台同步生效。":data.shareQQ ? "已保存。微信和 QQ 下次聊天时都能使用。" : "已保存。仅微信可用。", true);
    if (action === "delete") notify("共享资料已清空。", true);
  } catch (err) {
    if (!el("quick").hidden) {
      lock();
      notify(err === 401 ? "链接已失效或已使用。请在私聊中重新发送 /setting。" :
        "登录未完成，请刷新页面检查登录状态，或重新发送 /setting。");
    } else if (err === 401) {
      lock();
      if (action !== "read") notify("登录已过期。请在微信或已授权的 QQ 私聊重新发送 /setting。");
    } else if (err === 403) notify("验证码有误，请重新操作。");
    else if (err === 409) notify("资料或绑定已变更。请先复制未保存的内容，再刷新页面核对。");
    else if (err === 400) notify("请至少填写一项，去掉联系方式、密钥、链接或特殊括号后重试。");
    else notify("没有收到确认，请检查网络后重试。");
  } finally {
    busy = false;
    document.querySelectorAll("main button").forEach(b => b.disabled = false);
  }
}
el("editor").onsubmit = e => {
  e.preventDefault();
  run("save",{revision, fields:Object.fromEntries(names.map(k => [k,el(k).value])), shareQQ:el("shareQQ").checked});
};
el("remove").onclick = async () => {
  if (await confirmClear(false)) run("delete",{revision});
};
el("logout").onclick = () => run("logout");
window.addEventListener("pagehide",lock);
window.addEventListener("pageshow",e => {if(e.persisted) run("read")});
function redeemLink() {
  if (!pendingTicket || busy) return;
  const ticket = pendingTicket;
  pendingTicket = undefined;
  el("quickHint").textContent = "正在安全登录…";
  el("acceptLink").hidden = true;
  run("login", {ticket});
}
el("acceptLink").onclick = e => { if (e.isTrusted) redeemLink(); };
function openLink(activated) {
  if (pendingTicket === undefined) return run("read");
  if (!pendingTicket) {
    lock();
    return notify("登录链接不完整，请打开完整链接或重新发送 /setting。");
  }
  el("login").hidden = true;
  el("quick").hidden = false;
  // Require a tap in webviews without activation metadata or for a preview.
  if (activated && !document.prerendering && document.visibilityState === "visible" && window.top === window) redeemLink();
}
window.addEventListener("hashchange",()=>{
  if(location.pathname === "/profile" && location.hash) location.reload();
});
openLink(${activated});
</script></html>`;
}
