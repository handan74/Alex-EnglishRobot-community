// Private chat commands are local to the running instance. Never issue a
// ticket, send a second message or call the model just to explain a command.
export function gettingStarted(chat,state) {
  const host=chat.env.ALEX_HOST;
  if(host==="preview")return "This is a trial chat. Connect WeChat or QQ on the home screen, then send /status in your private chat. Use /setting there for personal settings and /help for this guide.";
  const lines=["Just tell me what you need in English or Chinese."];
  if(host!=="node"){
    const login=host==="console"
      ?"Paste the one-time ticket into the private page in your management console within 5 minutes."
      :chat.issuePrivateCode&&chat.journal?.profiles?.origin
        ?"Open the private link within 5 minutes."
        :"First set up the private page in your Cloudflare deployment settings.";
    lines.push("/setting - Manage your preferences. "+login+" Don't share login details.");
  }
  lines.push("/status - Check the connection.");
  lines.push("/help - Show this guide again.");
  return lines.join("\n");
}
