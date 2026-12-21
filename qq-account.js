import { randomBytes } from "node:crypto";
import { QQApi } from "./qq-api.js";
export async function qqAccount(ask){
  const account = {
    appId: await ask("QQ 机器人 AppID "), appSecret: await ask("AppSecret（隐藏输入） ", true),
    userOpenid: await ask("本人在该机器人的 user_openid（回车使用一次性配对，不能填 QQ 号） ", true)
  };
  const cfg = { appId: String(account?.appId || ""), appSecret: account?.appSecret };
  if (!/^\d{4,24}$/.test(cfg.appId) || !cfg.appSecret) throw new Error("QQ 凭据不完整。");
  const accountId = account.userOpenid;
  if (accountId && !/^[\w-]{12,128}$/.test(accountId)) throw new Error("请核对 user_openid。");
  try {
    const api = new QQApi(cfg);
    const gateway = await api.request("/gateway");
    if (!gateway.url?.startsWith("wss://")) throw new Error();
  } catch { throw new Error("QQ 凭据或网关检查失败，未写入配置。"); }
  if (accountId) cfg.owner = accountId;
  else {
    cfg.pairCode = randomBytes(12).toString("hex");
    cfg.expires = Date.now() + 30 * 60000;
  }
  return cfg;
}
