export const operationsStyle=`
#popup .ops-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--rule);font-size:14px}
.ops-row small,.ops-metric small{display:block}
.ops-state{border-radius:20px;background:var(--soft);color:var(--soft-ink);padding:4px 10px;font-size:13px}
.ops-state.wait{background:var(--sand);color:var(--gold)}
.ops-state.bad{background:var(--danger-bg);color:var(--danger)}
#popup .ops-range,.ops-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:12px 0}
#popup .ops-range{background:var(--field);padding:4px;border:1px solid var(--border);border-radius:12px}
#popup .ops-range button{margin:0;padding:7px 2px;font-size:14px}
#popup .ops-range [aria-pressed=true]{background:var(--accent);color:var(--on-accent)}
.ops-summary{background:var(--soft);border-radius:14px;padding:14px 8px;text-align:center}
.ops-metric{color:var(--soft-ink);font-size:17px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.ops-detail{font-size:14px;margin:14px 0 8px}
.ops-day{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;margin:10px 0 0;font-variant-numeric:tabular-nums}
.ops-day meter{width:100%;height:12px;accent-color:var(--accent)}
.ops-detail summary{cursor:pointer;font-weight:600;color:var(--link);padding:6px 0}
.ops-detail small{display:block;margin:8px 0;overflow-wrap:anywhere}
.ops-table{table-layout:fixed;width:100%;font-size:13px;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ops-table td,.ops-table th{padding:9px 2px;text-align:right;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
.ops-table th{color:var(--muted);font-weight:500}
.ops-table :first-child:is(td,th){width:33%;text-align:left}
.ops-table :last-child:is(td,th){width:30%}
`;

export function operationsPage(){
  return String.raw`
let opsRequest=0,dashboardDays=1;
function updateIdentity(){
 if(!el("dashName"))return;
 el("dashName").textContent="主模型 · "+(el("dashName").dataset.remote||workspace.model||"当前部署未提供");
 el("dashHost").textContent=[workspace.host,workspace.version&&"管理端 "+workspace.version].filter(Boolean).join("  ·  ");

}
async function operations(days=1,force=false){
 const request=++opsRequest,old=el("detail").firstChild;
 const query={op:"operations",days};
 dashboardDays=days;
 if(force)cached.delete(JSON.stringify(["manage",query]));
 let info;
 try{
   info=await (desktop?readOnce(query,"manage",20000):api(query));
 }catch(e){
   if(!desktop||e===401||e==="obsolete")throw e;
   if(request===opsRequest)pageError("dashboard",e);
   return;
 }
 if(request!==opsRequest||closed||(desktop?activePage!=="dashboard":!pop.open||old!==el("detail").firstChild))return;
 const {status,total,services,traffic,issue}=info;
 const names={tick:"定时触发",poll:"微信轮询",gateway:"QQ 连接",send:"文字发送",upload:"媒体上传",
   media:"媒体发送",note:"语音气泡",encode:"语音转码",chat:"文字聊天",vision:"看图",listen:"原声听音",
   outreach:"主动思考",cards:"生成词卡",scan:"截图识词",pdf:"PDF 转换",tts:"语音合成",draw:"绘图"};
 const reasons={access:"授权或权限异常",limit:"服务限流",service:"上游服务异常",rejected:"请求被拒绝",
   timeout:"请求超时",format:"返回格式异常",network:"网络或请求异常",other:"未能确认成功"};
 const time=ms=>new Date(ms+28800000).toISOString().slice(5,16).replace("T"," ");
 const num=n=>n==null?"未知":n.toLocaleString("zh-CN");
 const amount=(currency,v)=>currency+" "+v.toLocaleString("zh-CN",{maximumFractionDigits:9});
 const items=[node("small","北京时间 · "+time(info.now)+" 更新")];
 const detailsPane=node("div"),usage=node("div"),heading=node("div",undefined,"metric-heading");
 if(desktop){
   const title=node("div"),name=node("strong"),host=node("small");
   name.id="dashName";host.id="dashHost";title.append(name,host);
   const banner=node("div");banner.id="dashHeading";
   banner.append(title,button("刷新",()=>navigate("dashboard",true),"refresh"));
   const grid=node("div",undefined,"overview");grid.append(detailsPane,usage);
   panes.dashboard.replaceChildren(banner,grid);
   function fact(key,text){
     const row=node("div",undefined,"ops-row"),value=node("strong",text);
     row.append(node("span",key),value);detailsPane.append(row);
     return value;
   }
   detailsPane.append(node("h3","机器人信息"));
   if(info.model)name.dataset.remote=info.model;
   fact("聊天平台",data.qqOnly?"QQ":data.shared?"微信、QQ":"微信");
   fact("长期记忆",learningState());
   fact("聊天存档",data.settings.initialized?num(data.total)+" 条"+(data.settings.enabled?"":" · 已暂停"):"未开启");
   detailsPane.append(node("h3","运行状态","group"));
   updateIdentity();
 }
 if(info.partial)items.push(node("p","有统计写入失败，本次数据可能不完整。"));
 function signal(kind){
   const row=node("div",undefined,"ops-row"),left=node("div",names[kind]),last=status[kind];
   const stale=!last||info.now-last.at>180000;
   let label=!last?"暂无记录":stale?"更新延迟":!last.ok?"异常":kind==="tick"?"已触发":kind==="poll"?"已响应":"已连接";
   if(kind==="gateway"&&!info.connected)label="未连接";
   left.append(node("small",last?"最近 "+time(last.at):"等待首次更新"));
   row.append(left,node("span",label,"ops-state"+(stale?" wait":!last.ok||label==="未连接"?" bad":"")));
   items.push(row);
 }
 signal("tick");if(!info.qqOnly)signal("poll");
 if(info.shared)signal("gateway");
 else items.push(node("small","当前仅显示微信与网页用量。QQ 需要已授权的共享绑定。"));
 if(issue){
   const prefix=issue.kind==="tick"||issue.kind==="outreach"||issue.kind==="gateway"||issue.kind==="poll"?"":issue.side==="qq"?"QQ · ":"微信/网页 · ";
   items.push(node("p","最近一次异常 · "+time(issue.at)+"\n"+prefix+names[issue.kind]+" · "+reasons[issue.reason]));
 }
 const range=node("div",undefined,"ops-range");
 for(const [n,title] of [[1,"今天"],[7,"近 7 天"],[30,"近 30 天"]]){
   const b=button(title,()=>operations(n));
   b.setAttribute("aria-pressed",String(n===days));range.append(b);
 }
 if(desktop){
   detailsPane.append(...items.splice(0));
   heading.append(node("h3","模型与用量"),range);
   items.push(heading);
 }else items.push(node("h3","模型与用量","group"),range);
 const metrics=node("div",undefined,"ops-summary");
 for(const [title,value] of [["调用",num(total.calls)],["失败",num(total.failed)],["已知 Token",num(total.tokens)]]){
   const block=node("div",undefined,"ops-metric");
   block.append(node("strong",value),node("small",title));metrics.append(block);
 }
 items.push(metrics);
 if(total.calls){
   const cost=info.costs.map(c=>amount(c.currency,c.amount)).join(" · ");
   items.push(node("strong",cost?"已知费用 · "+cost:"费用未知"));
   if(total.calls>total.priced)items.push(node("p",num(total.calls-total.priced)+" 次调用没有明确金额和币种，未按免费计算。"));
   const detail=total.detailed?"，其中 "+num(total.detailed)+" 次有明细，输入 "+num(total.input)+"，输出 "+num(total.output):"";
   items.push(node("small",num(total.metered)+" / "+num(total.calls)+" 次调用返回 Token"+detail+"。"));
 }else items.push(node("p","所选时段还没有模型调用记录。"));
 function table(headers){
   const grid=node("table",undefined,"ops-table");
   function append(list,tag){
     const row=node("tr");for(const text of list)row.append(node(tag,text));grid.append(row);
   }
   append(headers,"th");return {grid,add:cells=>append(cells,"td")};
 }
 if(total.calls){
   const model=table(["功能","调用","失败","Token"]);
   for(const [kind,row] of Object.entries(services))model.add([names[kind],num(row.calls),num(row.failed),num(row.tokens)]);
   items.push(model.grid);
 }
 const pricesFor=row=>{
   const prices=info.costs.filter(c=>row[c.currency]!=null).map(c=>amount(c.currency,row[c.currency]/1e9));
   const unknown=row.calls-(row.priced||0);
   return prices.concat(unknown?[num(unknown)+" 次费用未知"]:[]).join(" · ");
 };
 if(days>1&&total.calls){
   const history=node("details",undefined,"ops-detail");
   history.append(node("summary","按天查看调用与费用"));
   const rows=Object.entries(info.daily).reverse(),peak=Math.max(...rows.map(([,r])=>r.calls));
   history.append(node("small","仅列出有调用记录的日期。条形长度代表相对调用次数。"));
   for(const [date,row] of rows){
     const line=node("div",undefined,"ops-day"),bar=node("meter");
     bar.max=peak;bar.value=row.calls;bar.setAttribute("aria-label",date+" 调用次数");
     line.append(node("span",date.slice(5)),bar,node("strong",num(row.calls)+" 次"));
     history.append(line,node("small",num(row.failed)+" 次失败 · "+num(row.tokens)+" Token · "+pricesFor(row)));
   }
   items.push(history);
 }
 const details=node("details",undefined,"ops-detail");
 details.append(node("summary","查看最近调用与费用明细"));
 for(const [kind,row] of Object.entries(services)){
   details.append(node("small",names[kind]+" · "+time(row.at)+(row.ok?" 成功":" 失败")+" · "+pricesFor(row)));
 }
 if(total.calls)items.push(details);
 if(desktop)usage.append(...items.splice(0));
 items.push(node("h3","上传与发送","group"));
 for(const side of info.qqOnly?["qq"]:info.shared?["wx","qq"]:["wx"]){
   const title=side==="wx"?"微信":"QQ",group=traffic[side];
   if(!group){items.push(node("p",title+" · 暂无记录"));continue}
   const delivery=table([title,"成功","失败","最近"]);
   for(const [kind,row] of Object.entries(group))delivery.add([names[kind],num(row.calls-row.failed),num(row.failed),time(row.at)]);
   items.push(delivery.grid);
 }
 items.push(node("p","发送成功仅表示平台已受理，无法确认手机是否显示或播放。重试和回退按实际尝试分别统计。"),
   node("small","按北京时间保留 30 天汇总，所有个人空间共用。"+(info.first?"最早记录 "+info.first+"。":"")+
    "仅统计功能上线后的请求。金额来自服务返回，按币种分别合计，未接入平台账单。"));
 if(desktop){
   const trafficDetails=node("details",undefined,"ops-detail");
   trafficDetails.append(node("summary","上传与发送"),...items.slice(1,-1));
   detailsPane.append(trafficDetails);usage.append(items.at(-1));
   return;
 }
 show("运行与用量",items,[button("返回设置",()=>settings()),button("刷新",()=>operations(days),"primary")]);
}
`;
}
