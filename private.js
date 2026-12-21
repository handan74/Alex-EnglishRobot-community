import {profileRequest} from "./profile-page.js";

// This origin is only used inside the Request adapter. No DNS or external requests.
export const internalOrigin="https://local.invalid";

export function setupPages(chat){
  const profiles=chat.profiles;
  const issue=profiles.issue.bind(profiles);
  profiles.issue=async access=>{
    const message=await issue(access);
    return "Paste this one-time ticket into Private page in your Alex console within 5 minutes. Don't share it.\n"+message.split("#").at(-1);
  };
}

// A browser cookie on 127.0.0.1 would be sent to unrelated local services.
// Keep authorization in the tab, with no tokens in the path, query or cookies.
export async function privatePage(req,res,chat,authorized){
  const post=req.method==="POST";
  if(!post && (req.method!=="GET"||!["/history","/profile","/profile/edit"].includes(req.url)))return false;
  if(post && (!authorized||!chat||!/^\/api\/[a-z-]+$/.test(req.url)||req.headers["content-type"]!=="application/json"))return false;
  const target=chat;
  if(post&&!target)return false;
  const headers={"Content-Type":"application/json",Origin:internalOrigin};
  if(post){
    const token=req.headers["x-private"];
    if(typeof token==="string"&&/^[a-f0-9]{64}$/.test(token))headers.Cookie="__Host-alex="+token;
    headers["Content-Length"]=req.headers["content-length"]||"0";
  }
  const request=new Request(internalOrigin+req.url,{method:req.method,headers,...(post?{body:req,duplex:"half"}:{})});
  const response=await profileRequest(request,{PROFILE_ORIGIN:internalOrigin,BINDING_ID:true,OWNER:true,
    CHAT:{idFromName:()=>0,get:()=>({fetch:(url,init)=>target.fetch(new Request(url,init))})}});
  for(const [k,v] of response.headers)if(!["set-cookie","strict-transport-security","content-length"].includes(k))res.setHeader(k,v);
  const token=response.headers.get("set-cookie")?.match(/^__Host-alex=([a-f0-9]{64})/);
  if(token)res.setHeader("X-Private",token[1]);
  res.statusCode=response.status;
  let body=await response.text();
  if(!post){
    const bridge='const localFetch=(path,opts)=>fetch(path,{...opts,headers:{...opts.headers,"X-Admin":sessionStorage.admin||"","X-Private":sessionStorage.privateToken||""}});';
    const storage=chat?.env.ALEX_STORAGE||"当前运行环境";
    body=body.replace("Cloudflare 私有数据库，直到你主动删除",storage)
      .replace("资料将存入 Cloudflare","资料将存入"+storage)
      .replace("可能增加云端存储费用","使用"+storage)
      .replace("传回自己的 Worker","传回"+storage)
      .replace("微信和 QQ 共用记录，保留到你删除","记录保存在"+storage)
      .replaceAll('fetch("/api/', 'localFetch("/api/').replace(/<script nonce="[^"]+">/,tag=>tag+bridge)
      .replace('<div id="access">','<div id="access" hidden>')
      .replace("已保存。仅微信可用。","已保存到当前空间。")
      .replace('<button class="tag" id="logout"', '<a href="/" class="tag">机器人管理</a><button class="tag" id="logout"')
      .replace('location.replace("/profile")','location.replace("/")')
      .replace('<div id="login">','<div id="login"><a href="/">← 返回机器人管理，输入一次性凭证</a>')
      .replace('点开 Alex 发来的链接即可登录。链接','返回机器人管理页，在私人网页入口粘贴凭证。凭证');
  }
  res.end(body);
  return true;
}
