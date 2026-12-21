export const loginOrigin = "https://ilinkai.weixin.qq.com";
export function trustedOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".weixin.qq.com") || url.port) {
    throw new Error("微信返回的服务器地址异常，请重新绑定。");
  }
  return url.origin;
}

export async function wechat(origin, path, body, token, timeout = 15000, signal) {
  const headers = {
    "iLink-App-Id": "bot",
    "iLink-App-ClientVersion": String(0x030001)
  };
  if (body) {
    headers["Content-Type"] = "application/json";
    headers.AuthorizationType = "ilink_bot_token";
    headers["X-WECHAT-UIN"] = btoa(String(crypto.getRandomValues(new Uint32Array(1))[0]));
  }
  if (token) {
    headers.Authorization = "Bearer " + token;
    body.base_info = { channel_version: "3.0.1/english-chat-1.0", bot_agent: "EnglishChat/1.0" };
  }
  const response = await fetch(trustedOrigin(origin) + "/ilink/bot/" + path, {
    headers, method: body ? "POST" : "GET", redirect: "manual",
    body: body ? JSON.stringify(body) : undefined, signal: signal || AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw Object.assign(new Error("微信 HTTP " + response.status),{
    status:response.status, rejected: response.status === 400 || response.status === 415
  });
  const result = JSON.parse(await response.text(), (key, value, context) => {
    if (["message_id", "msg_id", "svr_id"].includes(key) && typeof value === "number") {
      return context?.source ?? (Number.isSafeInteger(value) ? String(value) : undefined);
    }
    return value;
  });
  const code = Number(result.ret) || Number(result.errcode);
  if (code) throw Object.assign(new Error("微信服务错误 " + code), { code, rejected:true });
  return result;
}
