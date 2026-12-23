import { operationsPage, operationsStyle } from "./operations-page.js";
import { backupPage } from "./backup-page.js";
import { copyControls } from "./copy-controls.js";
import { appearancePicker, themeHead } from "./theme.js";
import { portrait } from "./assets/card-art.js";

const desktopStyle=`
main{padding:0;gap:12px}
aside{overflow:auto;background:var(--surface);border-radius:20px;scrollbar-width:thin;padding:16px 10px}
.brand{margin:0 0 20px 8px}.brand img{width:40px;height:40px}.brand b{font-size:20px}
nav{gap:4px}nav button{display:flex;gap:12px;align-items:center;font-size:15px;padding:12px}
nav svg{width:19px;height:19px;flex:none}
#account{margin-bottom:0;padding:10px 6px 0}
article{box-shadow:none;border:0;--gutter:clamp(18px,2vw,36px)}
header{padding:18px var(--gutter) 14px;flex:none}
#logout{background:var(--field);color:var(--muted)}#logout:hover{color:var(--danger);background:var(--danger-bg)}
main.preferences :is(#dates,.bar,#thread,footer,#back){display:none}
main.preferences article{grid-column:2/-1}
.pane{overflow:auto;min-height:0;flex:1;scrollbar-gutter:stable;scrollbar-width:thin;padding:0 var(--gutter) 20px;overflow-wrap:anywhere}
.pane h3{font-size:16px;margin:0 0 12px}.pane h3.group:not(:first-child){margin-top:22px}
.pane small{display:block;line-height:1.6;font-size:13px}.pane p{color:var(--muted);font-size:14px;margin:9px 0 14px;white-space:pre-line}
.pane button{font-size:14px;font-weight:600}
.pane .section-link{background:var(--soft);color:var(--soft-ink);padding:15px 14px;text-align:left}
.pane .section-link:hover{background:var(--soft-border)}
.section-link::after{display:none}
#preferences,.overview{display:grid;align-content:start;grid-template-columns:minmax(210px,.86fr) minmax(290px,1.14fr);gap:clamp(20px,2.5vw,48px)}
#preferences .links{display:grid;gap:9px;grid-template-columns:repeat(auto-fit,minmax(min(146px,100%),1fr))}
.pane label{display:flex;align-items:center;justify-content:space-between;padding:12px 0;gap:10px;font-size:14px;border-top:1px solid var(--rule)}
.options button,.pane .actions button:not(.primary,.danger),.refresh{background:var(--field);margin:6px 6px 6px 0}
.options button:hover,.refresh:hover{background:var(--hover)}
.options button.danger{background:var(--danger-bg)}
.pane .actions{flex-wrap:wrap;gap:8px}
.pane .memory-filters{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.memory-filters input{min-width:140px}
#memoryPane .line{padding:14px 0;border-bottom:1px solid var(--rule);display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 14px}
#memoryPane .line>*{grid-column:1}
#memoryPane .line .actions{grid-column:2;grid-row:1/3}
#memoryPane .actions button{padding:6px 10px;margin:0}
.learning-state{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0;flex-wrap:wrap}
.learning-state button{padding:6px 10px;color:var(--link);background:var(--soft)}
.pane .learning-state p{margin:0}
.pane :is(input,textarea):focus-visible{outline-offset:1px}
.pane .settingSaved{color:var(--link);margin:0 0 8px}
.note-history summary{font-size:13px;color:var(--link);cursor:pointer}
#editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 20px}
#editor label{border:0;padding:0;display:block;font-weight:600}
#editor :is(input,textarea){display:block;width:100%;font-size:14px;line-height:1.6;font-family:inherit;font-weight:400;padding:10px 12px;margin-top:6px;color:var(--ink);background:var(--field);border:1px solid var(--border);border-radius:10px}
#editor textarea{resize:vertical;font-size:14px;line-height:1.6;min-height:72px}
#editor .actions{grid-column:1/-1}
#editor .actions small{flex:1 1 260px}
#backupPane .section-link{margin:0 12px 12px 0}
#dashHeading,.ops-row,.metric-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}
#dashHeading{padding:14px 18px;background:var(--soft);color:var(--soft-ink);border-radius:14px;margin-bottom:20px}
#dashHeading strong{font-size:18px;overflow-wrap:anywhere}
#dashHeading small{color:inherit}
#dashHeading button{margin:0;background:var(--surface);color:var(--link);white-space:nowrap}
.ops-row{font-size:14px;border-bottom:1px solid var(--rule);padding:10px 0}
.ops-row strong{text-align:right;font-weight:600}
#dashboardPane .ops-state{white-space:nowrap}
.metric-heading{flex-wrap:wrap}.metric-heading h3{margin:0}
.ops-range{display:flex;gap:3px;padding:3px;background:var(--field);border-radius:10px}
.ops-range button{padding:6px 10px;font-size:13px}
.ops-range [aria-pressed=true]{background:var(--accent);color:var(--on-accent)}
.ops-summary{background:var(--field);padding:16px 4px}
.ops-metric strong{font-size:clamp(19px,2.1vw,30px);font-weight:600}
#dashboardPane .ops-table{margin:10px 0}
#dashboardPane details{margin-top:14px}
.pane .emptyState{color:var(--muted);margin:20px 0}
@media(max-width:870px){#preferences,.overview{display:block}.links,.overview>div:first-child{margin-bottom:22px}.pane{padding-inline:16px}}
@media(max-width:720px){aside{padding:4px 6px;border-radius:0}.brand{display:none}main{gap:6px}nav{width:100%;display:grid;grid-template-columns:repeat(3,1fr);gap:2px}nav button{justify-content:center;white-space:nowrap;padding:7px 4px;font-size:13px}nav svg{display:none}#editor{grid-template-columns:1fr}#memoryPane .line{display:block}#editor :is(input,textarea){font-size:16px}header{padding:10px 16px}}
@media(min-width:721px) and (max-height:470px){
 aside{padding:10px}.brand{margin-bottom:10px}#account{display:none}
 nav button{padding:8px 12px}
}
@media(min-width:721px) and (max-height:360px){
 .brand{display:none}nav{gap:2px}nav button{padding:clamp(4px,calc(8vh - 15px),10px) 10px}
}
`;

export function historyPage(nonce,desktop=false){
  return String.raw`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>我和 Alex · 聊天记录</title>
${themeHead(nonce)}
${copyControls(nonce)}
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.55 system-ui,"Microsoft YaHei",sans-serif}
button,input,select{font:inherit;color:inherit;border:0;background:none;border-radius:10px;padding:9px 13px}button,select{cursor:pointer}button:hover{background:var(--hover)}:focus-visible{outline:3px solid var(--focus)}
main{width:100%;height:100vh;height:100dvh;display:grid;grid-template-columns:clamp(166px,15vw,264px) minmax(0,1fr);grid-template-rows:minmax(0,1fr);padding:clamp(14px,1.4vw,28px);gap:clamp(12px,1.3vw,26px)}
aside,article{display:flex;flex-direction:column;min-height:0;min-width:0}aside{padding:12px 10px}header,nav,.bar,.brand,footer,.actions{display:flex;align-items:center;gap:8px}.brand{gap:12px;margin-bottom:40px}.brand img{width:52px;height:52px;border-radius:50%;border:2px solid var(--surface)}.brand b{font:600 26px Georgia}.brand small{display:block}
small,footer,.meta{font-size:12px;color:var(--muted)}nav{align-items:stretch;flex-direction:column}nav button{text-align:left;font-weight:600;padding:12px 16px}nav button.on,.primary{background:var(--accent);color:var(--on-accent)}button.primary:hover{background:var(--accent-hover)}aside p{margin-top:auto;font-size:13px;color:var(--muted)}
article{background:var(--surface);border:1px solid var(--border);border-radius:22px;overflow:hidden;box-shadow:0 8px 32px var(--shade)}header{padding:22px 24px 10px;justify-content:space-between}h1{font-size:21px;margin:0}.tag{font-size:12px;background:var(--sand);color:var(--gold);padding:4px 9px;border-radius:12px}
.bar{padding:8px 24px 16px;border-bottom:1px solid var(--rule)}input,select{background:var(--field);min-width:0;border:1px solid var(--border);font-size:14px}input{flex:1;width:100%}.arrow:disabled{opacity:.35;cursor:default}
#thread{overflow:auto;flex:1;padding:0 26px 16px;scrollbar-width:thin;scrollbar-color:var(--scroll) transparent}
.day{text-align:center;font-size:12px;color:var(--muted);margin:20px 0 14px}.row{display:flex;flex-direction:column;align-items:flex-start;gap:5px;margin:14px 0}.me{align-items:flex-end}
.text{border-radius:4px 17px 17px 17px;padding:11px 16px;max-width:79%;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.55;text-align:left}.row .text{background:var(--bubble)}.row.me .text{background:var(--mine);border-radius:17px 4px 17px 17px}.meta{margin:0 3px}.meta i{font-style:normal;color:var(--link)}.meta i.qq{color:var(--qq)}.hit .text{outline:2px solid var(--focus)}mark{color:#35230a;background:var(--match);border-radius:3px}.text:hover{box-shadow:0 0 0 1px var(--link)}footer{border-top:1px solid var(--rule);justify-content:space-between;padding:8px 20px}footer button{color:var(--link);font-weight:600;font-size:14px;flex-shrink:0}
dialog .actions{justify-content:flex-end;flex-wrap:wrap}dialog .primary{min-width:80px}dialog label{display:flex;align-items:center;justify-content:space-between;padding:12px 0;gap:8px}input[type=checkbox]{accent-color:var(--accent);flex:0 0 20px;height:20px}h2{margin:0;font-size:19px}dialog p{font-size:14px;color:var(--muted);white-space:pre-line;overflow-wrap:anywhere}dialog button:not(.copy-action){margin-top:10px}#back{font-size:13px;padding:6px 9px;background:var(--soft)}.danger:hover{box-shadow:inset 0 0 0 1px var(--danger)}.danger,.danger:hover{color:var(--danger);background:var(--danger-bg)}#linked{background:var(--field);border-radius:12px;padding:12px}[hidden]{display:none!important}
#dates{min-height:0;overflow:auto;scrollbar-width:thin}
#toggleDates{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-size:14px;background:var(--field);border:1px solid var(--border);white-space:nowrap}
#toggleDates:hover,#toggleDates[aria-expanded=true],#toggleDates.filtered{background:var(--soft);border-color:var(--soft-border)}
#dates button{margin:0}
#dates .month,.date-head{display:flex;align-items:center;justify-content:space-between;gap:4px}
.date-head{padding-bottom:18px}
.date-head h2{font-size:18px}
#dates .month{margin-bottom:16px}
#dates select{padding:7px 3px;background:transparent;border-color:transparent;color:var(--ink);font-weight:600;cursor:pointer}
#dates select:hover{background:var(--hover)}
#dates .arrow,#dismiss{display:grid;place-items:center;width:34px;height:34px;padding:0;flex-shrink:0}
#dismiss{font-size:21px}
#calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));align-items:center;text-align:center;gap:5px 2px;font-variant-numeric:tabular-nums}
#calendar span{color:var(--muted);font-size:13px;padding-bottom:5px}
#calendar button{justify-self:center;position:relative;padding:0;aspect-ratio:1;width:min(100%,42px);border-radius:50%;font-size:14px;font-weight:600;background:var(--soft);color:var(--soft-ink)}
#calendar button:disabled{color:var(--inactive);font-weight:400;cursor:default;background:transparent}
#calendar button:enabled:hover,#calendar button[aria-pressed=true],#calendar button[aria-pressed=true]:disabled{background:var(--accent);color:var(--on-accent)}
#dates .date-actions{display:flex;align-items:center;justify-content:space-between;margin:16px 0 0;font-size:13px}
#allDays{color:var(--link);padding:8px 10px;font-weight:600;background:var(--soft)}
.date-actions span{display:flex;align-items:center;gap:6px;color:var(--muted)}
.date-actions span:before{content:"";display:block;width:10px;height:10px;background:var(--soft-border);border-radius:50%}
#dates h3{margin:22px 0 8px;padding-top:20px;border-top:1px solid var(--rule);font-size:15px}
#days button{width:100%;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:5px;text-align:left;padding:14px 10px;font-size:14px}
#days button[aria-pressed=true]{background:var(--soft)}
#days span{grid-column:1/-1;color:var(--muted);font-size:13px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
#days p{color:var(--muted);font-size:14px}
#dateDialog{width:min(94%,376px);padding:18px;max-height:92dvh}
#dateDialog #days,#dateDialog h3{display:none}
main>#dates{display:none}
@media(min-width:721px){
  aside{overflow:auto;padding:12px 4px}
  article{--gutter:clamp(20px,2vw,48px)}
  article header,.bar,#thread,article footer{padding-inline:var(--gutter)}
  .text{max-width:min(80%,72ch)}
  .day{display:flex;align-items:center;gap:18px}
  .day::before,.day::after{content:"";flex:1;height:1px;background:var(--rule)}
}
@media(min-width:1480px){
  main:not(.expanded){grid-template-columns:clamp(206px,14vw,264px) minmax(0,1fr) clamp(300px,18vw,380px)}
  main:not(.expanded)>#dates{display:block;padding:22px clamp(16px,1.3vw,26px);border:1px solid var(--border);background:var(--surface);border-radius:22px}
  .text,nav button{font-size:16px}
  .meta,.day,footer{font-size:13px}
  .bar{gap:12px}
  .bar select{min-width:134px}
}
@media(max-width:720px){
  #toggleDates{padding:9px;font-size:13px;gap:5px}
}
@media(max-width:380px){
  #toggleDates{padding-inline:6px}
  #toggleDates svg{display:none}
}
@media(max-width:720px){main{display:flex;flex-direction:column;padding:0;gap:0}aside{flex-direction:row;align-items:center;justify-content:space-between;padding:10px;flex-shrink:0}.brand{margin:0;gap:5px}.brand img{width:34px;height:34px}.brand b{font-size:20px}.brand small,aside p{display:none}nav{flex-direction:row;gap:0}nav button{font-size:13px;padding:10px 8px}article{flex:1;border:0;border-radius:17px 17px 0 0}header{padding:12px 14px 6px}h1{font-size:18px}.bar{padding:8px 12px 12px;gap:5px}.bar input{font-size:16px;padding:8px}.bar select{padding:9px 4px;font-size:13px}#thread{padding:0 14px 8px}.text{max-width:90%}footer{padding:6px 12px}#back{font-size:12px}.tag{font-size:11px}}
@media(max-width:355px){.brand b{display:none}.bar select{max-width:82px}}
#popup{scrollbar-width:thin;scrollbar-color:var(--scroll) transparent;max-height:90dvh;width:min(94%,490px);overflow:auto}
#popup input:not([type=checkbox]),#popup select{min-width:0;width:100%;flex:1}
#popup .date-head{padding-bottom:0}
#appearance h3{margin:10px 0;font-size:15px}
#appearance .appearance{margin:0;max-width:none}
#appearance h3:last-child{border-top:1px solid var(--rule);padding-top:18px}
#popup label{gap:12px;font-size:14px}
#popup .line{padding:10px 0;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
#popup .speaking-week{background:var(--soft);color:var(--soft-ink);padding:14px 16px;border-radius:15px;overflow-wrap:anywhere}
#popup .speaking-week strong{font-size:18px}
#popup .speaking-week p{font-size:14px;margin:10px 0 2px}
#popup .speaking-entry b{font-size:18px}
#popup .speaking-entry p{margin:6px 0;line-height:1.55}
#popup .speaking-entry .actions{flex-wrap:wrap;justify-content:space-between}
#popup .memory-filters{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,120px);gap:8px}
@media(max-width:400px){#popup .memory-filters{grid-template-columns:1fr}}
#popup .note-history{background:var(--soft);border-radius:12px;padding:10px 12px;font-size:14px}
#popup .note-history summary{cursor:pointer;color:var(--soft-ink)}
#popup .note-history p{margin-bottom:0}
.line .actions{display:flex;gap:5px;justify-content:flex-end}
#popup small{display:block;margin:6px 0}
#popup button{font-size:14px}
#popup #closePopup{display:grid;place-items:center;width:36px;height:36px;margin:0;padding:0;font-size:22px;color:var(--muted)}
#appearance:not([hidden])+#detail label{padding:9px 0}
#appearance:not([hidden])+#detail small{margin:0 0 6px}
#popup .actions{display:flex;gap:8px;align-items:center}
#alarm{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);padding:12px 18px;border-radius:14px;background:var(--ink);color:var(--surface);width:max-content;max-width:90vw;z-index:2}
#alarm:empty{display:none}
#err{color:var(--danger)}
#intro{max-width:530px;margin:10vh auto;padding:24px;line-height:1.9}
#intro p{color:var(--muted)}
.page{display:block;margin:12px auto;font-size:14px;background:var(--soft)}
#account{overflow-wrap:anywhere}
${operationsStyle}
.backup-table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.backup-table td{padding:8px 4px;border-bottom:1px solid var(--rule);text-align:right}
.backup-table tr:first-child{font-weight:600;color:var(--muted)}
.backup-table td:first-child{text-align:left}
.backup-link{display:block;padding:12px;text-align:center;background:var(--accent);color:var(--on-accent);border-radius:12px;font-weight:600;text-decoration:none}
#popup input[type=password],#popup input[type=file]{max-width:100%;margin-bottom:8px}
#popup .section-link{display:flex;width:100%;align-items:center;justify-content:space-between;text-align:left;padding:13px 15px;background:var(--soft);color:var(--soft-ink);font-weight:600}
.section-link::after{content:"›";font-size:20px;line-height:1}
#popup h3.group{border-top:1px solid var(--rule);padding-top:16px;margin:18px 0 4px;font-size:15px}
#popup .categories{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px}
#popup .categories label{padding:8px 0}
@media(max-width:400px){#popup .categories{grid-template-columns:1fr}}
#popup .slot{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}
#popup .slot input[type=time]{width:140px;padding:8px;font-size:16px}
#popup .slot input:disabled{opacity:.6}
#popup .slot input[type=checkbox]{margin-inline:0}
#popup .slot label{justify-content:flex-start;gap:8px}
#popup .slot label input{order:-1}
#popup textarea{font:inherit;display:block;width:100%;color:var(--ink);background:var(--soft);border:1px solid var(--rule);border-radius:12px;padding:12px;resize:vertical}
#popup .word-row{display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:1px solid var(--rule);padding:8px 0;overflow-wrap:anywhere}
#popup .word-row button{flex-shrink:0}
#popup .subtle{margin:4px 0 12px;line-height:1.6}
@media(max-width:360px){#popup .slot input[type=time]{width:118px;font-size:14px}}
#popup img,#popup audio{max-width:100%;max-height:60dvh}
.row .media{font-size:13px;background:var(--soft);padding:6px 12px}
main:not(.ready)>#dates,main:not(.ready) .bar{display:none}
main:not(.ready) article{grid-column:2/-1}
#popup .meta{display:block}
@media(max-width:720px){#hint{font-size:11px}footer button{padding-inline:6px}}
${desktop?desktopStyle:""}
</style>
<main><aside><div class="brand"><img alt="" src="data:image/jpeg;base64,${portrait}"><div><b>Alex</b><small>我的私人空间</small></div></div>
<nav><button class="on" id="home">聊天记录</button><button id="memory">记忆</button><button id="profile">资料</button><button id="settings">设置</button></nav>
<p id="account"></p></aside>
<article><header><h1 id="title">我和 Alex</h1><button id="back" hidden>返回结果</button><button class="tag" id="logout">退出登录</button></header>
<div class="bar"><input autocomplete="off" maxlength="160" id="query" type="search" aria-label="搜索对话" placeholder="搜索对话"><input type="hidden" id="date"><select id="side" aria-label="平台"><option value="">全部平台</option><option value="WeChat">微信</option><option value="QQ">QQ</option></select><button id="toggleDates" aria-controls="dates" aria-expanded="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></svg><span>收起日历</span></button></div>
<div id="thread"></div><footer><span id="hint"></span><button id="recent">回到最新 ↓</button></footer></article>
<section id="dates" aria-label="按日期浏览聊天">
<div class="date-head"><h2 id="dateTitle">聊天日历</h2><button id="dismiss" aria-label="收起日历">×</button></div>
<div class="month">
<button class="arrow" id="prevMonth" aria-label="上个月"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M13 4l-6 6 6 6"/></svg></button>
<select id="year" aria-label="年份"></select><select id="month" aria-label="月份"></select>
<button class="arrow" id="nextMonth" aria-label="下个月"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 4l6 6-6 6"/></svg></button>
</div>
<div id="calendar"></div>
<div class="date-actions"><span id="legend">有聊天记录</span><button id="allDays">全部日期</button></div>
<h3>本月对话</h3><div id="days"></div>
</section></main>
<dialog id="dateDialog" aria-labelledby="dateTitle"></dialog>
<dialog id="popup" aria-labelledby="caption"><div class="date-head"><h2 id="caption"></h2><button id="closePopup" aria-label="关闭弹窗">×</button></div><div id="appearance" hidden><h3>外观</h3>${appearancePicker}</div><div id="detail"></div><p id="err" role="alert"></p><div class="actions" id="actions"></div></dialog><div id="alarm" role="status"></div>
<script nonce="${nonce}">
const el=id=>document.getElementById(id),thread=el('thread'),q=el('query'),dateBox=el('date'),side=el('side'),pop=el('popup');
const layout=document.querySelector('main'),toggle=el('toggleDates'),panel=el('dates'),dateDialog=el('dateDialog');
const wide=matchMedia('(min-width:1480px)'),calendar=el('calendar'),year=el('year'),month=el('month');
const pad=n=>String(n).padStart(2,'0');
const formatDay=day=>day.replaceAll('-','/');
let period="",data,sequence=0,previous=null,expireTimer;
for(let i=1;i<=12;i++)month.add(new Option(i+' 月',pad(i)));
function syncDateButton(){
 const open=wide.matches?!layout.classList.contains('expanded'):dateDialog.open;
 toggle.setAttribute('aria-expanded',String(open));
 toggle.classList.toggle('filtered',!!dateBox.value);
 toggle.querySelector('span').textContent=dateBox.value?formatDay(dateBox.value):open&&wide.matches?'收起日历':'全部日期';
 toggle.setAttribute('aria-label',(open?'收起日历':'打开日历')+(dateBox.value?'，已选 '+formatDay(dateBox.value):'，全部日期'));
}
function closeCalendar(){
 if(dateDialog.open){dateDialog.close();layout.append(panel)}
 else if(wide.matches)layout.classList.add('expanded');
 syncDateButton();toggle.focus({preventScroll:true});
}
wide.addEventListener('change',()=>{
 if(dateDialog.open)dateDialog.close();
 layout.append(panel);syncDateButton();
});
toggle.onclick=()=>{
 if(wide.matches){layout.classList.toggle('expanded')}
 else{
  dateDialog.append(panel);dateDialog.showModal();
  (calendar.querySelector('button[aria-pressed=true]:enabled')||calendar.querySelector('button:enabled')||month).focus();
 }
 syncDateButton()
};
el('dismiss').onclick=closeCalendar;
dateDialog.addEventListener('cancel',e=>{e.preventDefault();closeCalendar()});
dateDialog.onclick=e=>{
 const box=dateDialog.getBoundingClientRect();
 if(e.target===dateDialog&&(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom))closeCalendar()
};
function pickDay(day){
 dateBox.value=day;
 period=day.slice(0,7);
 dateBox.oninput();
 if(dateDialog.open)closeCalendar()
}
el('allDays').onclick=()=>pickDay('');
year.onchange=month.onchange=()=>{period=year.value+'-'+month.value;refreshCalendar()};
function shiftMonth(delta){
 const next=new Date(Number(year.value),Number(month.value)-1+delta,1);
 period=next.getFullYear()+'-'+pad(next.getMonth()+1);
 refreshCalendar();
}
el('prevMonth').onclick=()=>shiftMonth(-1);
el('nextMonth').onclick=()=>shiftMonth(1);
function updateDays(info){
 period=info.month;
 const first=Number((info.first||period).slice(0,4)),last=Number((info.last||period).slice(0,4));
 year.replaceChildren();
 for(let y=Math.min(first,+period.slice(0,4));y<=Math.max(last,+period.slice(0,4));y++)year.add(new Option(y+" 年",y));
 const days=el('days'),active=panel.contains(document.activeElement)?document.activeElement:null;
 const target=active?.parentElement===days?days:active?.parentElement===calendar?calendar:null;
 const [y,m]=period.split('-').map(Number);
 year.value=String(y);month.value=pad(m);
 el('prevMonth').disabled=year.selectedIndex===0&&m===1;
 el('nextMonth').disabled=year.selectedIndex===year.length-1&&m===12;
 el('legend').textContent=q.value.trim()||side.value?'有匹配的记录':'有聊天记录';
 const groups=new Map(info.days.map(r=>[r.day,r]));
 calendar.replaceChildren();days.replaceChildren();
 for(const day of '一二三四五六日'){
   const label=document.createElement('span');label.textContent=day;calendar.append(label);
 }
 const length=new Date(y,m,0).getDate();
 for(let n=1;n<=length;n++){
   const c=document.createElement('button');
   if(n===1)c.style.gridColumnStart=String(new Date(y,m-1,1).getDay()||7);
   c.value=period+'-'+pad(n);c.textContent=n;
   const count=groups.get(c.value)?.total||0;
   c.title=formatDay(c.value)+' · '+count+' 条';
   c.setAttribute('aria-label',c.title);c.disabled=!count;
   c.setAttribute('aria-pressed',String(c.value===dateBox.value));
   c.onclick=()=>pickDay(c.value);calendar.append(c);
 }
 for(const [day,items] of groups){
  const button=document.createElement('button'),label=document.createElement('strong'),count=document.createElement('small'),snippet=document.createElement('span');
  button.value=day;button.setAttribute('aria-pressed',String(day===dateBox.value));button.onclick=()=>pickDay(day);
  label.textContent=m+' 月 '+Number(day.slice(-2))+' 日';count.textContent=items.total+' 条';
  snippet.textContent=items.snippet;
  button.append(label,count,snippet);days.append(button);
 }
 if(!groups.size){const empty=document.createElement('p');empty.textContent='本月没有匹配的聊天。';days.append(empty)}
 if(target)Array.from(target.children).find(b=>b.value===active.value)?.focus({preventScroll:true});
 syncDateButton()
}
let noticeTimer,calendarRequest=0,page={},searchTimer;
function node(tag,text,style){
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=text;
 if(style)n.className=style;
 return n;
}
function notice(text){
 clearTimeout(noticeTimer);
 el("alarm").textContent=text;
 noticeTimer=setTimeout(()=>el("alarm").textContent="",4500);
}
function failure(status){
 if(status===401||status==="obsolete"||!el("alarm"))return;
 const msg=({400:"请检查日期、内容长度或敏感信息。",403:"验证码有误或已失效，请核对后重试。",409:"内容或验证状态已变化，请重新打开并确认。",412:"当前绑定或共享范围与恢复空间不一致。请先在资料页核对 QQ 共享，恢复原授权范围后再切回原空间。",503:"存档暂时不可用，请稍后再试。"})[status]||"请求失败，请检查网络后重试。";
 if(pop.open)el("err").textContent=msg;else notice(msg);
}
function event(fn){
 return async e=>{
  try{await fn(e)}catch(err){failure(err)}
 };
}
function button(text,fn,style){
 const b=node("button",text,style);
 b.onclick=event(async()=>{b.disabled=true;try{await fn()}finally{b.disabled=false}});
 return b;
}
const desktop=${desktop};
let activePage="",profileData,summaryAt=0,notesData,chatAt=0,chatPending=false,workspace={},closed=false;
const panes={},pendingReads=new Map();
const routes=[
 ["dashboard","仪表盘","M3 3h7v7H3z M14 3h7v5h-7z M3 14h7v7H3z M14 12h7v9h-7z"],
 ["home","聊天记录","M5 4h14q2 0 2 2v10q0 2-2 2H9l-5 3v-3q-2 0-2-2V6q0-2 3-2z M7 9h9M7 13h6"],
 ["memory","记忆","M5 4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v17l-7-5-7 5z M9 7h6"],
 ["profile","资料","M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0"],
 ["settings","机器人设置","M3 7h6m4 0h8M3 17h11m4 0h3 M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
 ["backup","备份与恢复","M3 4v6h6 M3 10a9 9 0 1 1 2 8 M12 7v6l3 2"]
];
if(desktop){
 const nav=el("home").parentNode;
 nav.setAttribute("aria-label","日常管理");
 for(const [id,name,path] of routes){
   const b=el(id)||node("button");b.id=id;b.textContent=name;b.className="";
   const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
   const d=document.createElementNS(icon.namespaceURI,"path");d.setAttribute("d",path);
   for(const [key,value] of Object.entries({viewBox:"0 0 24 24",stroke:"currentColor","stroke-width":"1.8",fill:"none","stroke-linejoin":"round","stroke-linecap":"round","aria-hidden":"true"}))icon.setAttribute(key,value);
   icon.append(d);b.prepend(icon);nav.append(b);
   if(id==="home")continue;
   const pane=node("section",undefined,"pane");
   pane.id=id==="settings"?"preferences":id+"Pane";
   pane.setAttribute("aria-labelledby",id);
   pane.hidden=true;panes[id]=pane;thread.before(pane);
 }
 document.querySelector(".brand small").textContent="日常管理";
}
const settingsPane=panes.settings;
let settingsData;
let epoch=0;
const cached=new Map();
function invalidate(){
 epoch++;cached.clear();pendingReads.clear();chatAt=summaryAt=0;notesData=null;
}
function readOnce(body,path="manage",ttl=0){
 const key=JSON.stringify([path,body]),hit=cached.get(key);
 if(hit&&hit.until>Date.now())return Promise.resolve(hit.value);
 if(pendingReads.has(key))return pendingReads.get(key);
 const version=epoch;
 const task=api(body,path).then(value=>{
   if(closed||version!==epoch)throw "obsolete";
   if(ttl)cached.set(key,{value,until:Date.now()+ttl});
   return value;
 }).finally(()=>{if(pendingReads.get(key)===task)pendingReads.delete(key)});
 pendingReads.set(key,task);
 return task;
}
function choose(id){
 activePage=id;
 layout.classList.toggle("preferences",id!=="home");
 for(const [key,name] of routes){
   const current=key===id,b=el(key);
   b.classList.toggle("on",current);
   if(current){b.setAttribute("aria-current","page");el("title").textContent=name}
   else b.removeAttribute("aria-current");
   if(panes[key])panes[key].hidden=!current;
 }
}
function pageError(id,error){
 if(closed||error===401||error==="obsolete"||id!==activePage)return;
 const where=panes[id]||thread;
 where.replaceChildren(node("p","暂时无法加载，请检查连接后重试。","emptyState"),button("重新加载",()=>navigate(id,true),"primary"));
}
let pageTurn=0;
async function navigate(id,force=false){
 if(closed||!force&&activePage===id)return;
 const turn=++pageTurn;
 choose(id);
 const pane=panes[id]||thread;
 if(!pane.firstChild)pane.append(node("p","正在读取…","emptyState"));
 try{
   if(!profileData){
     const [profile,report]=await Promise.all([sessionRead||startSession(),readOnce({op:"summary"})]);
     if(turn!==pageTurn)return;
     profileData=profile;sync(report);
   }
   if(turn!==pageTurn)return;
   if(id==="profile"){if(!el("editor"))profileEditor();return}
   if(!data||force||Date.now()-summaryAt>30000){
     const report=await readOnce({op:"summary"});
     if(turn!==pageTurn)return;
     sync(report);
   }
   if(turn!==pageTurn)return;
   if(id==="settings"&&(force||settingsData!==data))settings();
   if(id==="dashboard")await operations(dashboardDays,force);
   if(id==="backup")await backups();
   if(id==="memory"&&notesData!==data.notes)notes();
   if(id==="home"){
     if(!chatPending&&(force||Date.now()-chatAt>20000))await render(page);
     else if(q.value.trim())el("title").textContent="搜索结果";
   }
 }catch(e){if(turn===pageTurn)pageError(id,e)}
}
function profileEditor(){
 const form=node("form"),fields={};form.id="editor";form.autocomplete="off";
 const initial=profileData;
 for(const [key,name,max,hint] of [
   ["nickname","怎么称呼你",40,"例如 Max"],["english","英语水平",80,"例如 日常交流没问题"],
   ["interests","兴趣爱好",200,"公路骑行、独立音乐，最近在学做面包"],
   ["style","喜欢怎样聊天",200,"例如 吐槽时先听我说"],
   ["about","关于你",320,"生活习惯、长期目标或正在做的项目"],
   ["recent","最近想聊的事",300,"例如 明天有场面试"]]){
   const label=node("label",name),field=node(max<=80?"input":"textarea");
   field.name=key;field.id=key;field.maxLength=max;field.value=initial.fields[key]||"";field.placeholder=hint;
   if(max>80)field.rows=max>200?3:2;
   fields[key]=field;label.append(field);form.append(label);
 }
 const row=node("div",undefined,"actions");
 const save=node("button","保存资料","primary");save.type="submit";
 const remove=button("清空资料",()=>show("清空手填资料？",[node("p",initial.single?"仅清空手填内容。":"清空可能会停止两端共享并使原共享存档暂时无法访问，建议先备份。")],
   [button("继续验证",()=>submit("delete"),"danger")]),"danger");
 remove.type="button";remove.hidden=!Object.keys(initial.fields).length;
 const hint=node("small",(initial.recentDate?"近况记录于 "+initial.recentDate+"。":"")+"近况保留在此，14 天后不再当作近况。");
 row.append(hint,remove,save);form.append(row);
 panes.profile.replaceChildren(node("p","按需填写就好。手填内容独立保存，Alex 也会根据你的记忆设置从日常聊天中了解你。"),form);
 async function submit(path){
   if(save.disabled)return;
   const body={revision:initial.revision};
   if(path==="save")Object.assign(body,{fields:Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.value])),shareQQ:!!initial.shareQQ});
   for(const field of form.elements)field.disabled=true;
   try{
     await verified(body,async result=>{
       if(result.revoked){lock();return}
       if(pop.open)pop.close();
       profileData=result;invalidate();profileEditor();
       if(path==="delete"&&initial.shareQQ&&!result.shareQQ){lock();return}
       notice(path==="save"?"资料已保存。":"手填资料已清空。");
       if(activePage&&activePage!=="profile")await navigate(activePage,true);
     },path);
   }catch(e){
     if(e===409)notice("资料已变更，请先复制未保存的输入，再重新进入日常管理。");
     else throw e;
   }finally{for(const field of form.elements)field.disabled=false}
 }
 form.onsubmit=event(e=>{e.preventDefault();return submit("save")});
}

function lock(){
 if(closed)return;closed=true;invalidate();
 clearTimeout(expireTimer);clearTimeout(searchTimer);sequence++;calendarRequest++;
 data=previous=null;
 document.body.replaceChildren();
 if(desktop){parent.postMessage("alex-lock",location.origin);return}
 location.replace("/profile");
}
async function api(body,path="manage"){
 const response=await fetch("/api/"+path,{method:"POST",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(response.status===401){lock();throw 401}
 if(path==="word-file"&&response.status===422)return response.json();
 if(desktop&&path==="manage"&&["setting","note","remove","enable","restoreFinish","dropSpace","switchSpace"].includes(body.op)&&response.ok&&response.status!==202)invalidate();
 if(!response.ok)throw response.status;
 return response.json();
}
function sync(dataIn){
 summaryAt=Date.now();
 if(data!==dataIn&&data){notesData=null;chatAt=0}
 data=dataIn;layout.classList.toggle("ready",data.settings.initialized);
 el("account").textContent=(data.shared?"微信与 QQ":data.qqOnly?"仅 QQ":"仅微信")+" · "+data.total+" 条存档";
 el("hint").textContent=data.warning?"部分记录可能缺失":!data.settings.enabled?"存档未开启或已暂停":data.memoryOff?"记忆已暂停":"北京时间 · 共 "+data.total+" 条存档";
 side.querySelector('[value="QQ"]').disabled=!data.shared&&!data.qqOnly;
 side.querySelector('[value="WeChat"]').disabled=!!data.qqOnly;
}
function show(title,contents=[],actions=[],appearance=false){
 el("appearance").hidden=!appearance;
 el("caption").textContent=title;el("err").textContent="";
 el("detail").replaceChildren(...contents);
 el("actions").replaceChildren(button("关闭",()=>pop.close()),...actions);
 if(!pop.open)pop.showModal();
 pop.scrollTop=0;
}
el("closePopup").onclick=()=>pop.close();
pop.onclose=()=>{if(pop.open)return;el("detail").replaceChildren();el("actions").replaceChildren()};
function filters(){return {q:q.value.trim(),platform:side.value,start:dateBox.value,end:dateBox.value}}
async function refreshCalendar(){
 const who=++calendarRequest;
 try{
  const request={op:"calendar",...filters(),month:period};
  const info=await (desktop?readOnce(request):api(request));
  if(who===calendarRequest)updateDays(info);
 }catch(e){failure(e)}
}
const label=m=>m.platform==="QQ"?"QQ":"微信";
function time(m){
 return m.at?new Date(m.at+28800000).toISOString().slice(11,16):"时间未知";
}
function bubble(m,word){
 const me=m.role==="user",row=node("div",undefined,me?"row me":"row");
 const meta=node("div",undefined,"meta");
 const desc=[time(m),m.legacy?"导入的旧记录":"",m.quoted?"引用":"",m.kind==="voice"?(me?"语音转写":"音频"):m.kind==="image"?"图片":"",m.clipped?"已截短":"",m.status==="unconfirmed"?"发送未确认":""];
 meta.append(me?"我 · ":"Alex · ",node("i",label(m),m.platform==="QQ"?"qq":"")," · "+desc.filter(Boolean).join(" · "));
 const b=button("",async()=>{
  if(!word)return deletion({target:"message",id:m.id,linked:true});
  previous={...filters(),period,page,scroll:thread.scrollTop};
  side.value=q.value=dateBox.value="";period=m.day.slice(0,7);
  await render({around:m.id});
 },"text");
 const text=m.content||"［无文字］",lower=text.toLowerCase();
 let i=0,j;
 while(word&&(j=lower.indexOf(word,i))>=0){
  b.append(text.slice(i,j),node("mark",text.slice(j,j+word.length)));i=j+word.length;
 }
 b.append(text.slice(i));
 if(m.content)meta.append(copyAction(b,"复制消息正文"));
 row.append(meta,b);
 if(m.attachment)row.append(button(m.kind==="voice"?"播放录音":"查看图片",async()=>{
   const {file}=await api({op:"attachment",id:m.id});
   if(!file){notice("附件已不可用。");return}
   const media=node(m.kind==="voice"?"audio":"img");media.controls=true;media.src=file;media.alt="聊天图片";
   show(m.kind==="voice"?"录音":"图片",[media]);
 },"media"));
 return row;
}
async function render(position={},scroll){
 if(desktop&&activePage!=="home"){chatAt=0;return}
 const who=++sequence;
 const request=filters(),word=request.q.toLowerCase();
 if(!data.settings.initialized){
   calendar.replaceChildren();el("days").replaceChildren();
   const intro=node("div");intro.id="intro";
   intro.append(node("h2","从这里开始翻看聊天记录"),node("p",
    "开启后，将导入"+(data.shared?"微信和 QQ 各":data.qqOnly?"QQ ":"微信")+"最多 200 条仍可找回的旧消息。已丢弃的内容无法恢复。文字、语音转写和图片配文保存在 Cloudflare 私有数据库，直到你主动删除。"),
    node("p","Alex 可以根据话题回忆旧聊天，只把相关片段发给当前模型。你可以在设置里单独关闭检索或暂停新增存档。原件默认不保存。"),
    button("开启存档并导入旧记录",async()=>{sync(await api({op:"enable"}));await render()},"primary"));
   if(data.memoryOff)intro.replaceChildren(node("p","记忆已暂停。请先在设置里恢复记忆，再开启存档。"));
   thread.replaceChildren(intro);
   return;
 }
 let response;
 if(desktop)chatPending=true;
 try{
   const list={op:"list",...request,...position};
   [response]=await Promise.all([desktop?readOnce(list):api(list),refreshCalendar()]);
 }catch(e){
   if(desktop&&who===sequence&&e!=="obsolete"){chatAt=0;pageError("home",e);return}
   throw e;
 }finally{if(who===sequence)chatPending=false}

 if(who!==sequence)return;
 page=position;chatAt=Date.now();
 const {rows,older,newer}=response;
 if(!desktop||activePage==="home")el("title").textContent=word?"搜索结果":desktop?"聊天记录":"我和 Alex";el("back").hidden=!previous;
 thread.replaceChildren();
 if(older&&rows.length)thread.append(button("↑ 更早的消息",()=>render({before:rows[0].id}),"page"));
 let day=null,anchor;
 for(const m of rows){
  if(day!==m.day){
   day=m.day;thread.append(node("div",day?formatDay(day):"日期未知","day"));
  }
  const row=bubble(m,word);
  if(m.id===position.around){anchor=row;row.classList.add("hit")}
  thread.append(row);
 }
 if(newer&&rows.length)thread.append(button("更新的消息 ↓",()=>render({after:rows.at(-1).id}),"page"));
 if(!rows.length){
  thread.append(node("p",data.total?"没有匹配的记录。试试其他关键词或日期。":"暂时没有可显示的存档。"));
 }
 if(scroll!==undefined)thread.scrollTop=scroll;
 else if(anchor)anchor.scrollIntoView({block:"center"});
 else thread.scrollTop=word||position.after||request.start?0:thread.scrollHeight;
}
el("back").onclick=event(async()=>{
 if(!previous)return;
 const old=previous;previous=null;
 q.value=old.q;side.value=old.platform;dateBox.value=old.start;period=old.period;
 await render(old.page,old.scroll);
});
for(const field of [q,side,dateBox])field.oninput=event(async()=>{
 previous=null;clearTimeout(searchTimer);
 if(field===q){searchTimer=setTimeout(event(()=>render()),220);return}
 await render();
});
async function reset(){
 clearTimeout(searchTimer);previous=null;period=q.value=side.value=dateBox.value="";
 invalidate();
 sync(await api({op:"summary"}));
 if(desktop&&activePage!=="home"){if(activePage==="memory")notes();else if(activePage==="settings")settings();return}
 await render();
}
el("recent").onclick=event(reset);
if(!desktop)el("home").onclick=event(reset);
if(!desktop)el("profile").onclick=()=>location.assign("/profile/edit");
el("logout").onclick=event(async()=>{await api(desktop?{devices:true}:{},"logout");lock()});
function checkbox(title,checked,fn){
 const label=node("label",title),box=node("input");box.type="checkbox";box.checked=checked;
 box.onchange=event(async()=>{
   box.disabled=true;
   try{await fn(box.checked)}catch(e){box.checked=!box.checked;throw e}finally{box.disabled=false}
 });
 label.append(box);return label;
}
async function companionSettings(){
 const source=el("detail").firstChild;
 const status=await api({op:"companion"});
 if(!pop.open||source!==el("detail").firstChild)return;
 const values={...status.values};
 let resume=false;
 const option=(key,title)=>checkbox(title,values[key],on=>{values[key]=on});
 const items=[option("enabled","允许 Alex 偶尔主动找我"),
   node("small","北京时间 10:00–20:00，每天 0–2 次。刚聊过或上次还没回复时会留点空间。早晚问候和生词照常。")];
 if(data.memoryOff)items.push(node("p","记忆已暂停，额外消息也会暂停。","subtle"));
 if(status.quietUntil){
   const until=status.quietUntil>8640000000000000?"":new Date(status.quietUntil+28800000).toISOString().slice(5,16).replace("T"," ");
   items.push(checkbox("提前结束免打扰"+(until?"（至 "+until+"）":""),false,on=>{resume=on}));
 }
 if(status.waiting)items.push(node("p",status.unconfirmed?"上次发送未能确认。等下次聊天后再联系。":"Alex 正等你有空再聊，期间不会再发额外消息。","subtle"));
 items.push(node("h3","在哪儿联系我","group"),
   ...(data.qqOnly?[]:[option("WeChat","微信")]),...(data.shared||data.qqOnly?[option("QQ","QQ")]:[]),
   node("small","独立于早晚问候。两端都允许时，优先最近聊天的一端，只发一份。"),
   node("h3","什么时候联系","group"),
   option("adaptive","跟随我的聊天习惯"),
   node("small","参考两端近期聊天时段和回应速度，逐渐调整频率。每天最多两次。关闭后按随机时间安排。"),
   node("h3","聊些什么","group"));
 if(status.ai)items.push(option("smart","让 Alex 自己决定聊什么"),
   node("small","每天最多额外请求聊天模型两次，可能计费。根据下方授权使用近期聊天、兴趣和相关笔记，也可以决定不发。关闭后使用本地短句。"));
 items.push(option("follow","跟进近况和未聊完的话题"),
   node("small","开启后可结合近况、心情和上次没聊完的事。近况跟进也适用于晚间问候。"),
   node("h3","资讯与发现","group"),
   option("news","按兴趣分享公开资讯"),
   node("small","根据近期聊天和偏好在允许的栏目里挑选内容。聊天、笔记和资料不会发给资讯网站。"));
 const categories=node("div",undefined,"categories");
 const labels={tech:"科技与开发",games:"游戏",markets:"财经",cars:"汽车与赛车",
   ...(status.customTopics?{travel:"旅行与户外",photo:"摄影",science:"科学与太空",culture:"文化与艺术",
     music:"音乐",film:"影视与动漫",food:"美食与烘焙",sports:"体育与健身"}:{more:"其他栏目"})};
 for(const [key,text] of Object.entries(labels))categories.append(option(key,text));
 items.push(categories);
 let topics,consent;
 if(status.customTopics){
   topics=node("textarea");topics.rows=3;topics.maxLength=1620;topics.placeholder="例如 birdwatching、pottery、chess";
   topics.setAttribute("aria-label","自定义公开主题");
   topics.value=values.custom.join("\n");
   consent=checkbox("允许用以上主题搜索 Google 新闻",!!values.custom.length,()=>{});
   topics.oninput=()=>{consent.lastChild.checked=false};
   items.push(node("h3","自定义公开主题","group"),topics,
     node("small","每行一个英文关键词，最多 20 个。只填写可公开的兴趣，勿填姓名、联系方式或账号。修改后需重新勾选，清空并保存可停止搜索。"),
     consent);
 }else items.push(node("small","升级机器人后可单独选择更多栏目或添加自定义主题。"));
 items.push(
   option("explore","偶尔探索新兴趣"),
   node("small","只在允许的栏目中探索，分享一次不会把它当成你的固定爱好。"),
   node("small","关闭资讯和跟进后，仍可能收到轻松的英文闲聊。"));
 show("主动陪伴",items,[button("返回设置",settings),button("保存",async()=>{
   if(values.enabled&&!(values.WeChat&&!data.qqOnly)&&!(values.QQ&&(data.shared||data.qqOnly))){el("err").textContent="请至少选择一个平台，或关闭主动陪伴。";return}
   if(topics){
     const list=topics.value.split(/[、，\n]+/).map(v=>v.trim()).filter(Boolean);
     if(list.length>20||list.some(v=>v.length<2||v.length>80||!/[a-z]{2}/i.test(v))||new Set(list.map(v=>v.toLowerCase())).size!==list.length){
       el("err").textContent="请填写不重复的英文主题，每项 2～80 个字符，最多 20 项。";return;
     }
     if(list.length&&!consent.lastChild.checked){el("err").textContent="请确认可公开搜索这些主题，或清空主题后保存。";return}
     values.custom=list;
   }
   await api({op:"setCompanion",revision:status.revision,values,resume});
   if(pop.open&&items[0].isConnected)settings("主动陪伴设置已保存。");
 },"primary")]);
}
async function channelSettings(platform){
 const source=el("detail").firstChild;
 const {channels}=await api({op:"channels"});
 if(!pop.open||source!==el("detail").firstChild)return;
 const current=channels[platform];
 if(!current)throw 409;
 const values={...current.values},name=data.single?"Alex":label({platform});
 const other=data.single&&data.shared?channels.QQ:null;
 const times=[];
 function slot(key,title,min,max){
  const row=node("div",undefined,"slot"),time=node("input");
  const clock=key+"Time";
  time.type="time";time.min=min;time.max=max;time.value=values[clock];
  time.required=true;time.disabled=!values[key];time.setAttribute("aria-label",title+"时间");
  const toggle=checkbox(title,values[key],on=>{values[key]=on;time.disabled=!on});
  times.push({key,clock,time});
  row.append(toggle,time);
  return row;
 }
 const media=(key,title)=>checkbox(title,values[key],on=>{values[key]=on});
 const items=[
  node("p",data.single?"问候、记忆与学习共用，语音回复方式可以按平台设置。":"仅调整"+name+"，聊天记录和记忆的共享方式保持不变。","subtle"),
  node("h3","每日问候 · 北京时间","group"),
  node("small",!current.next?"当前已暂停问候。":!(current.active||other?.active)?"请先在绑定的私聊发送一条消息。":
    "按已保存设置，下次计划时间为 "+new Date(current.next+28800000).toISOString().slice(5,16).replace("T"," ")+"。实际送达需要收信进程在线和平台允许。"),
  slot("morning","上午","00:00","11:59"),slot("evening","下午或晚上","12:00","23:59"),
  node("small",(data.shared?"问候只发一份，优先最近聊天的平台。":"当天已发送的时段不会重发。")+"单独设置的任务不受问候开关影响，私聊说「查看我的任务」就能查到。"),
  node("h3","语音与图片","group"),
  ...(data.features?.audio===false?[node("small","当前仅使用转写。请在运行设置接入独立听音服务后再开启原声。")]:
    [media("voice","听取语音原声"),node("small","录音会交给"+(data.features?.audioHost||"当前模型")+"，可能产生费用。关闭后只使用已有转写。")]),
  media("vision","理解收到的图片"),node("small","开启后图片会交给模型，可能产生费用。"),
  media("stickers","聊天时配表情或小卡片"),node("small","卡片用现有插画制作。AI 生图仍需你主动要求，原件存档设置保持不变。")
 ];
 const secondary=other?{revision:other.revision,speech:other.values.speech,native:other.values.native}:undefined;
 if(data.features?.speech===false)items.push(node("small","朗读不可用。请先在运行设置配置语音合成服务。"));
 else if(values.speech)for(const [sideName,setting] of [[platform,values],...(secondary?[["QQ",secondary]]:[])]){
   const caption=label({platform:sideName})+"语音回复方式";
   const select=node("select");
   select.setAttribute("aria-label",caption);
   for(const [value,title] of [["manual","我要求时才朗读"],["replies","我发语音时酌情回复语音"],["auto","日常聊天时自然选择"]]){
     const opt=node("option",title);opt.value=value;select.append(opt);
   }
   select.value=setting.speech;
   select.onchange=()=>{setting.speech=select.value};
   items.push(node("h3",caption,"group"),select,
     ...(sideName==="QQ"?[checkbox("优先发送 QQ 语音气泡",setting.native!==false,on=>{setting.native=on})]:[]),
     node("small",(sideName==="QQ"?"关闭语音气泡后，朗读改发 MP3 文件。":"微信朗读使用 MP3 文件。")+
       "自动语音保留文字，不设固定间隔，可能连续发送并产生合成费用。定时消息仍发文字。"));
 }
 show(name+" · 提醒与多模态",items,[button("返回设置",settings),button("保存",async()=>{
   for(const {key,clock,time} of times){
     if(!values[key])continue;
     if(!time.reportValidity())return;
     values[clock]=time.value;
   }
   await api({op:"channel",platform,revision:current.revision,values,secondary});
   if(pop.open&&items[0].isConnected)settings(name+"设置已保存。");
 },"primary")]);
}
function wordImport(value=""){
 const input=node("textarea");input.rows=7;input.value=value;
 input.placeholder="每行一个英文单词，也可以用逗号分隔";input.setAttribute("aria-label","生词列表");
 const picker=node("input");picker.type="file";picker.accept=".pdf,.png,.jpg,.jpeg,.webp";picker.setAttribute("aria-label","选择生词文件");
 const read=button("识别文件",async()=>{
   const file=picker.files[0];
   if(!file||file.size>4194304){el("err").textContent="请选择 4 MiB 以内的截图或 PDF。";return}
   if(file.type==="application/pdf"&&data.features?.pdf===""){el("err").textContent="PDF 识别未开启，请在运行设置配置提取服务或粘贴单词。";return}
   el("err").textContent="";
   read.textContent="正在识别…";
   try{
     const url=await new Promise((resolve,reject)=>{
       const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject("unreadable");r.readAsDataURL(file);
     });
     if(!picker.isConnected)return;
     const {words,reason}=await api({file:url},"word-file");
     if(!picker.isConnected)return;
     if(!words){
       el("err").textContent=({
         "pdf-disabled":"PDF 识别未开启。请在运行设置配置 PDF 提取服务，或直接粘贴单词。",
         "vision-disabled":"看图已关闭。请到提醒与多模态开启图片理解。",
         "private-list":"检测到隐私信息或不保存的要求，请检查文件后再试。",
         "invalid-pdf":"文件内容与 PDF 格式不符，请重新导出。",
         "pdf-conversion":"暂时无法读取 PDF，请检查文件是否加密或损坏，也可稍后重试。"
       })[reason]||"未能识别截图，请尝试更清晰的图片。";
       return
     }
     if(!words.length){el("err").textContent="没有识别到单词。扫描版 PDF 请改用截图。";return}
     input.value=[input.value.trim(),...words].filter(Boolean).join("\n");
     el("err").textContent="已提取 "+words.length+" 个候选词，请核对后再加入。";
   }catch(error){
     if(!picker.isConnected)return;
     if(error==="unreadable")el("err").textContent="无法打开所选文件，请重新选择。";
     else if(error===409)el("err").textContent="请确认记忆已开启，并重新打开生词本。";
     else throw error;
   }finally{read.textContent="识别文件"}
 });
 show("导入生词",[node("p","只加入自己反复记不住的词。可直接粘贴，也可先识别文件。"),
   picker,read,node("small","截图交给"+(data.features?.vision||"看图模型")+"。"+(data.features?.pdf===""?"PDF 识别已关闭，请在运行设置配置。":"整份 PDF 交给 "+(data.features?.pdf||"Cloudflare")+"。")+"识别可能计费。文件不进聊天存档。请先删掉个人信息。"),
   input,node("small","确认前可直接修改。重复词保留原进度。生成卡片时仅将选中的生词发给聊天模型。")],
   [button("返回",()=>wordBook()),button("加入生词本",async()=>{
     const list=input.value.trim();
     if(!list){el("err").textContent="请输入生词。";return}
     const encoder=new TextEncoder(), batches=[];
     let batch="",size=0;
     for(const part of list.split(/(?<=[\s,，;；、])/u)){
       const bytes=encoder.encode(JSON.stringify(part)).length-2;
       if(bytes>8150){el("err").textContent="单个词条过长，请检查分隔符。";return}
       if(size+bytes>8150){batches.push(batch);batch="";size=0}
       batch+=part;size+=bytes;
     }
     batches.push(batch);
     let added=0;
     input.readOnly=read.disabled=true;
     try{
       for(let i=0;i<batches.length;i++){
         if(!input.isConnected)return;
         el("err").textContent="正在导入第 "+(i+1)+" / "+batches.length+" 批";
         added+=(await api({op:"wordAdd",text:batches[i]})).added;
         input.value=batches.slice(i+1).join("");
       }
     }finally{input.readOnly=read.disabled=false}
     await wordBook(0,"新加入 "+added+" 个词，已有词不重复添加。");
   },"primary")]);
}
async function wordBook(page=0,message=""){
 const info=await api({op:"words",page});
 if(!pop.open)return;
 const content=[node("p","共 "+info.total+" 个词 · "+info.due+" 个到期或待学"),
   node("small","早上最多 5 个到期词，晚上复习当天学过的词。默认跟随问候。想单独安排，可以说「每天早上八点给我发词汇，晚上九点复习」。说「查看我的任务」可查时间和结果。"),
   checkbox("启用生词练习",!info.paused,async on=>{await api({op:"wordPause",value:!on})}),
   button("粘贴单词或导入截图、PDF",()=>wordImport(),"section-link")];
 if(message)content.unshift(node("p",message,"subtle"));
 if(data.memoryOff)content.push(node("small","当前记忆已暂停，恢复后才能导入和练习。"));
 for(const r of info.rows){
   const row=node("div",undefined,"word-row"),name=node("div",r.word);
   name.append(node("small",(r.served?"下次 "+r.due:"待学习")+" · 忘记 "+r.misses+" 次"));
   row.append(name,button("移除",()=>show("移除生词",[node("p","从生词本移除 "+r.word+" 和复习进度？已发送的聊天记录保留。")],
     [button("返回",()=>wordBook(page)),button("确认移除",async()=>{
       await api({op:"wordRemove",word:r.word});await wordBook(info.rows.length===1?Math.max(0,page-1):page);
     },"danger")])));content.push(row);
 }
 if(page)content.push(button("上一页",()=>wordBook(page-1)));
 if((page+1)*30<info.total)content.push(button("下一页",()=>wordBook(page+1)));
 if(info.total)content.push(button("清空生词本",()=>verified({op:"wordClear"},()=>wordBook()),"danger"));
 content.push(node("small","生词和进度独立保存。清空聊天和记忆时会保留生词本，清空生词本也会保留聊天记录。"));
 show("我的生词本",content,[button("返回设置",settings)]);
}
const speechFocus={sound:"发音",stress:"重音",linking:"连读",rhythm:"节奏",intonation:"语调"};
async function growth(page=0){
 const source=el("detail").firstChild;
 const info=await api({op:"speaking",page});
 if(!pop.open||source!==el("detail").firstChild)return;
 const week=node("div",undefined,"speaking-week");
 week.append(node("small","近七天 · "+info.start+" 至 "+info.end+" · 北京时间"),
   node("strong",info.week?"听音 "+info.week+" 条 · 其中跟读 "+info.attempts+" 条":"还没有口语记录"));
 for(const topic of info.topics){
  week.append(node("p",topic.target+" · "+speechFocus[topic.focus]),
    node("small",topic.n+" 次反馈，"+topic.clearCount+" 次清晰，"+(topic.n-topic.clearCount)+" 次可再练"));
  if(topic.change)week.append(node("small",topic.change==="clear"?"上次建议多练后，最近两次都读清楚了。":"之前读清楚过，最近两次可以再练一练。"));
 }
 if(!info.week)week.append(node("p","试着用英语聊聊今天。听清原声并有转写时，Alex 才能留下简短建议。"));
 else if(info.topics.every(t=>t.n<3))week.append(node("small","同一发音点的记录还少，先看每次的具体建议。"));
 const content=[week,checkbox("记录口语建议和跟读结果",!info.paused,async checked=>{
   await api({op:"speakingPause",value:!checked});await growth(page);
 })];
 if(data.memoryOff||data.learningOff)content.push(node("p","记忆或自动学习已暂停。恢复后才能新增成长记录和跟读。"));
 content.push(node("small","微信和 QQ 共用记录，保留到你删除。这里不另存录音，不补录旧聊天。暂停后保留已有记录，日常听音建议仍可使用。"));
 const help=node("details",undefined,"note-history");
 help.append(node("summary","怎样跟读？"),node("p","在聊天里告诉 Alex 想跟读的短语。听完示范后，30 分钟内在任一端发英语语音，换话题就结束。示范可能产生费用。"),
   commandCopy("跟读 take it easy"),node("small","近 14 天同一发音点出现三次练习建议时，Alex 可能问你要不要试试。每 7 天最多邀请一次，回复 yes 才发示范。"));
 content.push(help,node("h3","全部记录 · "+info.total,"group"));
 for(const item of info.rows){
   const entry=node("div",undefined,"line speaking-entry"),actions=node("div",undefined,"actions");
   const date=new Date(item.at+28800000).toISOString().slice(0,10);
   entry.append(node("small",date+" "+time(item)+" · "+(item.platform==="WeChat"?"微信":"QQ")+" · "+(item.practice?"跟读":"日常聊天")),
    node("b",item.phrase),node("p",item.tip));
   actions.append(node("small",speechFocus[item.focus]+" · "+(item.result==="clear"?"清晰":"可再练")),
    button("删除",()=>show("删除这条成长记录？",[
     node("b",item.phrase),node("p",item.tip),node("small","保留原聊天和其他成长记录。删除后无法恢复。")
    ],[button("返回",()=>growth(page)),button("确认删除",async()=>{
      await api({op:"speakingDelete",id:item.id});await growth(info.rows.length===1&&page?page-1:page);
    },"danger")]),"danger"));
   entry.append(actions);content.push(entry);
 }
 if(page)content.push(button("上一页",()=>growth(page-1)));
 if((page+1)*20<info.total)content.push(button("下一页",()=>growth(page+1)));
 if(info.total)content.push(button("清空成长记录",()=>verified({op:"speakingClear"},()=>growth()),"danger"));
 show("英语成长",content,[button("返回设置",()=>settings())]);
}
function settings(saved){
 const prefs=data.settings;
 const option=(title,key,value)=>checkbox(title,value,async checked=>{
   const result=await api({op:"setting",key,value:checked});sync(result);
   if(desktop&&activePage!=="settings"){
     if(activePage==="memory")notes();
     if(activePage==="dashboard")await operations(dashboardDays);
     notice("已保存。");return;
   }
   settings();await render();
   if(desktop){
     const label=Array.from(settingsPane.querySelectorAll("label")).find(e=>e.textContent===title);
     const saved=node("small","已保存 · "+(key==="learning"?learningState():checked?"已开启":"已关闭"),"settingSaved");
     saved.setAttribute("role","status");label?.after(saved);
     setTimeout(()=>saved.remove(),4000);
   }
 });
 const contents=[node("h3","提醒与多模态","group"),
   button(data.single?"问候、语音与图片":"微信",()=>channelSettings(data.qqOnly?"QQ":"WeChat"),"section-link")];
 if(data.shared&&!data.single)contents.push(button("QQ",()=>channelSettings("QQ"),"section-link"));
 if(data.companion)contents.push(button("主动陪伴",companionSettings,"section-link"));
 if(data.speaking)contents.push(button("英语成长",()=>growth(),"section-link"));
 contents.push(button("我的生词本",()=>wordBook(),"section-link"),
   ...(!desktop?[button("运行与用量",()=>operations(),"section-link"),button("备份与恢复",()=>backups(),"section-link")]:[]),
   node("h3","存档与记忆","group"),
   node("p",(data.shared?"微信与 QQ 已互通":data.qqOnly?"当前仅 QQ":"当前仅微信")+" · "+data.total+" 条存档，"+data.recent+" 条近期消息。"));
 if(prefs.initialized){
   contents.push(option("存档新消息","enabled",prefs.enabled),node("small","暂停期间的聊天不会补录。近期对话、自动学习和旧记录回忆仍可使用。"),
   option("保存新图片","images",prefs.images),option("保存新录音和 Alex 的语音","audio",prefs.audio),
   node("small","仅保存可处理的图片和音频。没有文字转写的来信录音不会存档。录音可能转换为 WAV。附件占用额外存储空间，可能产生费用。关闭后保留已存文件。"),
   option("允许 Alex 检索存档","recall",prefs.recall),node("small","关闭后仍可在网页查看。近期上下文和长期笔记独立使用。"));
 }
 contents.push(option("自动学习长期记忆","learning",!data.learningOff),
   node("small","关闭自动学习后，已有记忆继续使用，仍可手动编辑。"));
 if(data.memoryOff)contents.push(option("恢复记忆","memory",false));
 else contents.push(button("暂停记忆并清空近期对话",()=>verified({op:"setting",key:"memory",value:false},async info=>{
    sync(info);settings();await render()
 })),node("small","暂停记忆期间停止读写记忆和存档。已存的笔记及存档保留，恢复后沿用原开关。"));
 contents.push(button("清空近期上下文",()=>deletion({target:"recent"}),"danger"));
 if(prefs.initialized)contents.push(button("按日期导出",()=>range(false)),button("按日期删除",()=>range(true),"danger"));
 contents.push(button("清空全部聊天和记忆",()=>deletion({target:"all"}),"danger"));
 if(!desktop)contents.push(button("撤销电脑授权",()=>show("撤销电脑授权",[node("p","已授权的电脑将无法自动登录。本次登录也会退出。")],
 [button("确认撤销",async()=>{await api({devices:true},"logout");lock()},"danger")])));
 if(saved&&!desktop)contents.unshift(node("p",saved,"subtle"));
 if(desktop){
   if(pop.open)pop.close();
   if(activePage!=="settings"){if(saved)notice(saved);return}
   const grid=node("div",undefined,"links");
   const fields=node("div",undefined,"options");
   for(const item of contents){
     if(item.classList.contains("section-link")){
       item.addEventListener("click",()=>show(item.textContent,[node("p","正在加载…")]),{capture:true});
       grid.append(item);
     }
     else fields.append(item);
   }
   const heading=fields.querySelector("h3");
   heading.textContent="常用功能";
   const cards=node("div");
   cards.append(heading,grid);
   if(!prefs.initialized)fields.insertBefore(button("前往聊天记录开启存档",()=>el("home").click(),"tag"),fields.querySelector("label"));
   for(const label of fields.querySelectorAll("label"))if(label.textContent==="自动学习长期记忆")label.classList.add("learn");
   settingsPane.replaceChildren(cards,fields);settingsData=data;
   if(saved)notice(saved);
   return;
 }
 show("设置",contents,[],true);
}
if(desktop){
 el("logout").textContent="退出并撤销授权";
 window.addEventListener("message",event(e=>{
   if(e.source!==parent||e.origin!==location.origin)return;
   if(e.data?.kind==="alex-info"){
     workspace=e.data;updateIdentity();return;
   }
   if(!data)return;
   if(e.data==="alex-wechat"||e.data==="alex-qq"){
     if(e.data==="alex-qq"&&!data.shared&&!data.qqOnly)return notice("尚未连接 QQ");
     show("提醒与多模态",[node("p","正在加载…")]);
     return channelSettings(data.single&&!data.qqOnly?"WeChat":e.data==="alex-qq"?"QQ":"WeChat");
   }
 }));
}
if(!desktop)el("settings").onclick=event(async()=>{sync(await api({op:"summary"}));settings()});
function editNote(n){
 const input=node("input");input.value=n?.quote||"";input.maxLength=80;input.placeholder="最多 80 个字符";
 show(n?"修改并固定记忆":"固定一条记忆",[node("p","固定的内容不会被自动学习改写。原对话保持不变。"+(n?.past?.length?"保存后只保留这里的说法，移除这条笔记的变化记录。":"")),input],
 [button("保存",async()=>{sync(await api({op:"note",text:input.value,id:n?.id,old:n?.quote}));notes()},"primary")]);
 input.focus();
}
const noteTypes={manual:"固定",name:"称呼",style:"交流方式",interest:"兴趣偏好",routine:"日常习惯",goal:"目标",plan:"近期计划",project:"项目进展",experience:"个人经历",shared:"共同话题",growth:"成长记录",mood:"短期心情",temporary:"近期变化"};
const noteSource=n=>(n.date||"日期未知")+" · "+(n.origin==="QQ"?"QQ":n.origin==="WeChat"?"微信":"来源未知");
function noteHistory(n){
 const details=node("details",undefined,"note-history");
 details.append(node("summary","之前的说法 · "+n.past.length+" 条"));
 for(const p of n.past.slice().reverse())details.append(node("p",noteSource(p)+"\n"+p.quote));
 return details;
}
function learningState(){return data.memoryOff?"记忆已暂停":data.learningOff?"仅手动维护":"自动学习中"}
function notes(){
 const filters=node("div",undefined,"memory-filters"),search=node("input"),type=node("select");
 search.type="search";search.placeholder="搜索记忆和过往说法";search.setAttribute("aria-label",search.placeholder);
 type.setAttribute("aria-label","记忆分类");
 type.add(new Option("全部分类",""));
 for(const [key,title] of Object.entries(noteTypes))if(data.notes.some(n=>n.kind===key))type.add(new Option(title,key));
 filters.append(search,type);
 const list=node("div"),count=node("p");
 const sorted=data.notes.slice().sort((a,b)=>(b.date||"").localeCompare(a.date||"")||b.id-a.id);
 function draw(limit=25){
  const query=search.value.trim().toLowerCase();
  const matches=sorted.filter(n=>(!type.value||type.value===n.kind)&&[n,...(n.past||[])].some(p=>p.quote.toLowerCase().includes(query)));
  list.replaceChildren();
  count.textContent="显示 "+Math.min(matches.length,limit)+" / "+matches.length+" 条。手填资料单独保留，过期仅影响笔记。";
  for(const n of matches.slice(0,limit)){
   const line=node("div",n.quote,"line"),actions=node("div",undefined,"actions");
   const status=n.former?" · 过往说法":n.change==="closed"?" · 已结束或取消":n.change==="correction"?" · 已更正":"";
   line.append(node("small",(noteTypes[n.kind]||"自动学习")+status+" · "+noteSource(n)));
   if(n.start&&n.change!=="closed")line.append(node("small","计划时间 "+n.start+(n.start===n.end?"":" 至 "+n.end)));
   if(n.expires)line.append(node("small","笔记于 "+n.expires+" 过期（北京时间）"));
   if(n.past?.length)line.append(noteHistory(n));
   if(!n.former)actions.append(button("编辑",()=>editNote(n)));
   actions.append(button("删除",()=>deletion({target:"note",id:n.id,linked:true}),"danger"));
   line.append(actions);list.append(line);
  }
  if(matches.length>limit)list.append(button("查看更多",()=>draw(limit+25),"page"));
 }
 search.oninput=type.onchange=()=>draw();
 draw();
 const add=button("新增固定记忆",()=>editNote(),"primary");
 if(desktop){
   if(pop.open)pop.close();
   const state=node("div",undefined,"learning-state");
   state.append(count,button(learningState()+" · 设置",async()=>{
     await navigate("settings");
     if(activePage==="settings")settingsPane.querySelector(".learn input")?.focus();
   }));
   filters.append(add);panes.memory.replaceChildren(filters,state,list);notesData=data.notes;
 }else show("Alex 的记忆",[filters,count,list],[add]);
}
if(!desktop)el("memory").onclick=event(async()=>{sync(await api({op:"summary"}));notes()});

${operationsPage()}
${backupPage()}
async function verified(request,done,path="manage"){
 const verb=path==="delete"?"清空":({backup:"备份",restore:"恢复",switchSpace:"切换",dropSpace:"删除",export:"导出",setting:"暂停"})[request.op]||"删除";
 const res=await api(request,path);
 if(!res.verify)return done(res);
 const code=node("input");code.dataset.privateCode="";code.autocomplete="off";code.placeholder="AX-XXXX-XXXX-XXXX";code.maxLength=20;
 show("二次验证",[node("p","在微信或已授权的 QQ 私聊里向 Alex 发送以下指令，核对操作后，在 5 分钟内粘贴验证码。不要重新申请登录链接。"),commandCopy("/verify"),code],
  [button("确认"+verb,async()=>done(await api({...request,code:code.value.trim()},path)),"primary")]);
 code.focus();
}
let previewRequest=0;
async function deletion(target){
 const id=++previewRequest;
 const p=await api({op:"preview",...target});
 if(id!==previewRequest)return;
 const contents=[];
 if(target.target==="message"||target.target==="note"){
   contents.push(checkbox(target.target==="message"?"同时删除直接关联的回复、记忆和成长记录":"同时删除直接关联的对话和成长记录",target.linked,
     linked=>{el("actions").lastChild.disabled=true;return deletion({...target,linked})}));
   if(!target.linked)contents.push(node("small","其余回复或记忆仍可能被 Alex 提起。"));
 }
 if(target.target==="all")contents.push(node("p",data.shared?"将清空微信和 QQ 的全部存档、近期对话和长期笔记。":"将清空当前平台的全部存档、近期对话和长期笔记。"));
 if(target.target==="range")contents.push(node("p",target.start+" 至 "+target.end+" · "+(target.platform||"全部平台")));
 if(target.target==="recent")contents.push(node("p","仅清空近期上下文，保留长期笔记和存档。允许检索时 Alex 仍能回忆旧对话。"));
 contents.push(node("p","存档 "+p.archived+" 条，近期上下文 "+p.recent+" 条，笔记 "+p.notes.length+" 条，成长记录 "+p.speaking+" 条。近期消息可能与存档重叠。"));
 for(const n of p.notes){
  contents.push(node("div","记忆 · "+n.quote,"line"));
  if(n.past?.length)contents.push(noteHistory(n));
 }
 for(const m of p.examples)contents.push(node("div",m.text,"line"));
 if(p.archived>p.examples.length)contents.push(node("small","仅展示部分记录。"));
 contents.push(node("p","删除后无法恢复。手填资料、平台客户端和已经下载的文件不受影响。"));
 show("删除预览",contents,[button("确认删除",()=>verified({op:"remove",...target,signature:p.signature},async()=>{
   pop.close();await reset();notice("已删除所选内容。");
 }),"danger")]);
}
function range(remove){
 const start=node("input"),end=node("input"),platform=side.cloneNode(true),format=node("select");
 start.type=end.type="date";start.value=end.value=dateBox.value;platform.removeAttribute("id");platform.value=side.value;
 format.add(new Option("Markdown","md"));format.add(new Option("JSON","json"));
 const field=(title,control)=>{const l=node("label",title);l.append(control);return l};
 let attachments=false;
 const content=[field("开始日期",start),field("结束日期",end),field("平台",platform)];
 if(!remove)content.push(field("格式",format),checkbox("包含已存附件（文件可能较大）",false,v=>attachments=v),node("small","日期留空可导出全部文字记录。文件只下载到本机，请妥善保存。"));
 show(remove?"按日期删除":"导出聊天记录",content,[button(remove?"预览删除":"申请导出",async()=>{
  if((remove&&(!start.value||!end.value))||(start.value&&end.value&&end.value<start.value))throw 400;
  const filters={start:start.value,end:end.value,platform:platform.value};
  if(remove)return deletion({target:"range",...filters});
  const request={op:"export",attachments,format:format.value,...filters};
  await verified(request,async page=>{
   const json=format.value==="json",chunks=json?["["]:[];
   let count=0;
   while(true){
    for(const m of page.rows){
     chunks.push(json?(count?",\n":"")+JSON.stringify(m):
       "### "+(m.day||"日期未知")+" "+time(m)+" · "+label(m)+" · "+(m.role==="user"?"我":"Alex")+"\n\n    "+m.content.replaceAll("\n","\n    ")+"\n\n");
     if(!json&&m.file)chunks.push("[附件]("+m.file+")\n\n");
     count++;
    }
    if(!page.after)break;
    page=await api({...request,after:page.after});
   }
   if(json)chunks.push("]");
   const url=URL.createObjectURL(new Blob(chunks,{type:json?"application/json":"text/markdown;charset=utf-8"}));
   const link=node("a");link.download="Alex-chat."+format.value;link.href=url;link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);pop.close();notice("已生成 "+count+" 条记录的导出文件。");
  });
 },"primary")]);
}
window.addEventListener("pagehide",()=>{document.body.replaceChildren()});
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
let sessionRead;
function startSession(){
 sessionRead=api({},"read").then(session=>{
   expireTimer=setTimeout(lock,Math.max(0,session.expires-Date.now()));
   return session;
 }).catch(e=>{sessionRead=null;throw e});
 return sessionRead;
}
if(desktop){
 for(const [id] of routes)el(id).onclick=event(()=>navigate(id));
 navigate("dashboard");
}else event(async()=>{await startSession();await reset()})();
</script></html>`;
}
