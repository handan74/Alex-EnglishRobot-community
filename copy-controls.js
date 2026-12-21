// Only copy an explicitly selected command or message. Never read the clipboard.
export function copyControls(nonce) {
  return `<style nonce="${nonce}">
.command-copy{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:var(--soft);border-radius:12px;padding:6px 8px 6px 14px;margin:12px 0}
.command-copy code{padding:0;font:600 16px/1.5 monospace;user-select:all;color:var(--soft-ink)}
button.copy-action{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:32px;margin:0;padding:5px 9px;border:0;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;color:var(--link);background:var(--surface)}
button.copy-action::before{content:"";width:9px;height:11px;margin:0 3px 3px 0;border:1.5px solid;border-radius:2px;box-shadow:3px 3px 0 -1px var(--surface),3px 3px 0 currentColor}
.meta button.copy-action{min-height:26px;margin-left:5px;padding:2px 6px;font-size:12px}
button.copy-action:hover{box-shadow:inset 0 0 0 1px var(--soft-border)}
</style>
<script nonce="${nonce}">
// A client without a code-block button may copy the entire Markdown message.
// Only inspect a paste the user initiates in a code field.
document.addEventListener("paste",event=>{
  if(!event.target.matches("input[data-private-code]"))return;
  const text=event.clipboardData?.getData("text/plain")||"";
  const matches=text.match(/\\bAX-(?:[A-Z2-9]{4}-){2}[A-Z2-9]{4}\\b/gi);
  if(matches?.length!==1)return;
  event.preventDefault();
  event.target.value=matches[0].toUpperCase();
});
function copyAction(target, label){
  const button=document.createElement("button");
  button.type="button";
  button.className="copy-action";
  button.title=label;
  button.textContent="复制";
  button.setAttribute("aria-label",label);
  button.setAttribute("aria-live","polite");
  let timer;
  button.onclick=async()=>{
    const text=target.textContent;
    if(!text)return;
    clearTimeout(timer);
    let copied=false;
    try{
      await navigator.clipboard.writeText(text);
      copied=true;
    }catch{
      if(!target.isConnected||target.textContent!==text||!target.getClientRects().length)return;
      const selection=window.getSelection();
      const range=document.createRange();
      range.selectNodeContents(target);
      selection.removeAllRanges();
      selection.addRange(range);
      try{copied=document.execCommand("copy")}catch{}
      if(copied)selection.removeAllRanges();
    }
    const message=copied?"已复制":"请手动复制";
    button.textContent=message;
    button.setAttribute("aria-label",message+"，"+label);
    timer=setTimeout(()=>{
      button.textContent="复制";
      button.setAttribute("aria-label",label);
    },2200);
  };
  return button;
}
function commandCopy(command,label="复制 "+command){
  const row=document.createElement("div");
  row.className="command-copy";
  const code=document.createElement("code");
  code.textContent=command;
  row.append(code,copyAction(code,label));
  return row;
}
</script>`;
}
