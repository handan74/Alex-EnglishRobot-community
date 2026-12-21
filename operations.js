import { beijingDate } from "./profile.js";

// Per-instance only. Never copy bindings, model payloads or chat state into logs.
const meters=new WeakMap();
const models=new Set(["chat","vision","listen","outreach","cards","scan","pdf","tts","draw"]);
const pulses=new Set(["tick","poll","gateway"]);
const allowed=new Set([...models,...pulses,"upload","send","media","note","encode"]);
const dayMs=86400000;
const firstDay=(now,days)=>beijingDate(now-(days-1)*dayMs);
const currencies=["CNY","USD","EUR"];
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e10;
const sums=["calls","failed","input","output","tokens","detailed","metered","priced",...currencies];

function usage(data){
  const result={};
  const u=data?.usage;
  const input=u?.input_tokens??u?.prompt_tokens, output=u?.output_tokens??u?.completion_tokens;
  if(count(input)&&count(output)){
    result.detailed=1;
    result.input=input;
    result.output=output;
  }
  if(count(u?.total_tokens)||result.detailed){
    result.metered=1;
    result.tokens=count(u?.total_tokens)?u.total_tokens:input+output;
  }
  // Require an explicit amount AND currency on the same object. Never infer
  // currency, prices, or a zero charge from a missing field or token count.
  for(const source of [u,data]){
    const price=source?.cost;
    const amount=price?.amount??price, currency=price?.currency??source?.currency;
    if(!currencies.includes(currency)||typeof amount!=="number"||!Number.isFinite(amount)||amount<0||amount>1e5)continue;
    const units=Math.round(amount*1e9);
    if(units/1e9!==amount)continue;
    result[currency]=units;
    result.priced=1;
    break;
  }
  return result;
}

export const httpError=(status,message)=>Object.assign(Error(message),{status});
function reason(error){
  const status=error?.status;
  if(status===429||error?.code===4008)return "limit";
  if(status===401||status===403||[-14,4004,4014,4914,4915].includes(error?.code))return "access";
  if(status>=500&&status<=599)return "service";
  if(status>=400&&status<500||error?.rejected)return "rejected";
  if(["TimeoutError","AbortError"].includes(error?.name))return "timeout";
  if(error?.name==="SyntaxError")return "format";
  if(error?.name==="TypeError")return "network";
  return "other";
}

function add(target,values){
  for(const key of sums)if(values[key]!=null)target[key]=(target[key]||0)+values[key];
  if(values.at>=(target.at||0)){
    target.at=values.at;
    target.ok=values.ok;
  }
  return target;
}

export class Operations{
  constructor(storage,profiles){
    this.sql=(sql,...args)=>Array.from(storage.sql.exec(sql,...args));
    this.wx=profiles.binding;
    this.qq=profiles.qqBinding?profiles.binding+profiles.qqBinding:null;
    this.lastPulse=new Map();
  }
  attach(env,qq=false){
    meters.set(env,{meter:this,qq});
  }
  clean(now){
    const date=beijingDate(now);
    if(date===this.cleaned)return;
    this.sql("CREATE TABLE IF NOT EXISTS alex_ops(day TEXT,scope TEXT,kind TEXT,stats TEXT,PRIMARY KEY(day,scope,kind))");
    this.sql("DELETE FROM alex_ops WHERE day<?",firstDay(now,30));
    this.cleaned=date;
  }
  record(qq,kind,error,values={},now=Date.now()){
    try{
      const scope=qq||kind==="outreach"?this.qq:this.wx;
      if(!scope||!allowed.has(kind))return;
      const pulse=pulses.has(kind);
      // Coalesce healthy socket heartbeats and idle polls. Errors and recovery
      // transitions are always published. Never write an event log.
      if(pulse&&!error&&kind!=="tick"&&Math.floor(now/60000)===this.lastPulse.get(kind))return;
      this.clean(now);
      const day=beijingDate(now);
      const previous=this.sql("SELECT stats FROM alex_ops WHERE day=? AND scope=? AND kind=?",day,scope,kind)[0];
      const stats=add(JSON.parse(previous?.stats||"{}"),{...values,at:now,ok:!error,calls:1,failed:error?1:0});
      this.sql("INSERT OR REPLACE INTO alex_ops VALUES (?,?,?,?)",day,scope,kind,JSON.stringify(stats));
      if(pulse)this.lastPulse.set(kind,error?null:Math.floor(now/60000));
      if(error){
        this.sql("DELETE FROM alex_ops WHERE scope=? AND kind='issue'",scope);
        this.sql("INSERT INTO alex_ops VALUES (?,?,'issue',?)",day,scope,JSON.stringify({at:now,kind,reason:reason(error)}));
      }
    }catch{
      // Monitoring must never interrupt delivery or cause a second model call.
      this.partial=true;
    }
  }
  snapshot(shared,days,now=Date.now()){
    if(![1,7,30].includes(days))throw new RangeError();
    this.clean(now);
    const start=firstDay(now,days),end=beijingDate(now);
    const rows=this.sql("SELECT day,scope,kind,stats FROM alex_ops WHERE day BETWEEN ? AND ? AND scope IN (?,?) ORDER BY day",
      firstDay(now,30),end,this.wx,shared?this.qq:null);
    const status={},traffic={},services={},daily={},total={calls:0,failed:0,metered:0,detailed:0,priced:0};
    let issue,first;
    for(const row of rows){
      const {kind,day}=row, value=JSON.parse(row.stats);
      const side=row.scope===this.wx?"wx":"qq";
      if(kind==="issue"){
        if(!issue||issue.at<=value.at)issue={...value,side};
        continue;
      }
      if(!allowed.has(kind))continue;
      first??=day;
      if(pulses.has(kind)){
        status[kind]={at:value.at,ok:value.ok};
        continue;
      }
      if(day<start)continue;
      if(models.has(kind)){
        add(services[kind]??={},value);
        add(daily[day]??={},value);
        add(total,value);
      }else{
        add((traffic[side]??={})[kind]??={},value);
      }
    }
    const costs=currencies.filter(k=>total[k]!=null).map(currency=>({currency,amount:total[currency]/1e9}));
    return {now,start,end,first,days,shared,status,issue,services,traffic,daily,total,costs,partial:!!this.partial};
  }
}

export function pulse(env,kind,error){
  const link=meters.get(env)|| (env && meters.get(Object.getPrototypeOf(env)));
  link?.meter.record(link.qq,kind,error);
}

export async function measure(env,kind,task){
  const link=meters.get(env)|| (env && meters.get(Object.getPrototypeOf(env)));
  if(!link)return task(()=>{});
  let values;
  try{
    const result=await task(data=>{
      try{values=usage(data)}catch{link.meter.partial=true}
    });
    link.meter.record(link.qq,kind,null,values);
    return result;
  }catch(error){
    link.meter.record(link.qq,kind,error||{},values);
    throw error;
  }
}
