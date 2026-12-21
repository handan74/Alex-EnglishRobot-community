import { checkedTarget, ask, run, reportFailure } from "./installer.js";
import { qqAccount } from "./qq-account.js";

async function main() {
  const {target:{name},secrets}=await checkedTarget();
  if (secrets.includes("QQ_CONFIG")) {console.log("已有 QQ 配置。未配对时请在绑定的微信私聊发送 /qqpair。");return}
  console.log("仅用于本人私聊。配置 QQ 后才会连接网关。QQ 将接入同一个 Alex，能访问已有资料、聊天、词库及设置。仅在已取得必要授权时继续。");
  if (await ask("输入目标 Worker 名确认绑定 " + name + " ")!==name) return;
  const cfg = {...await qqAccount(ask),single:true};
  await run(["secret", "put", "QQ_CONFIG", "--name", name], JSON.stringify(cfg));
  console.log("QQ 配置已写入。等待约一分钟，让定时任务启动连接。");
  if (cfg.pairCode) {
    console.log("请在 30 分钟内仅向你自己的 QQ 机器人私聊发送以下配对指令，切勿转发。");
    console.log("/pair " + cfg.pairCode);
  }
  console.log("在 QQ 私聊发送 /status 进行检查。此操作不调用模型。");
}

main().catch(reportFailure);
