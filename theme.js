// Apply the saved choice before first paint. CSS handles live system changes.
const dark = `
  color-scheme:only dark;
  --canvas:#101916;--surface:#192521;--field:#202f2a;--hover:#293f36;
  --ink:#e4f0e9;--muted:#adc3b9;--border:#394c44;--rule:#30423a;
  --accent:#86d9b7;--on-accent:#102e24;--accent-hover:#a2e7ca;
  --link:#8edebf;--soft:#233e33;--soft-ink:#b5ecd4;--soft-border:#406652;
  --bubble:#25362f;--mine:#1c483b;--qq:#a1c9f6;--scroll:#4c675b;
  --gold:#f3ca87;--sand:#423323;--focus:#edbd75;--match:#f6d38a;
  --danger:#ffb49e;--danger-bg:#452b24;--inactive:#82988d;
  --shade:#0004;--veil:#02090599;`;

export function themeHead(nonce) {
  return `<meta name="color-scheme" content="light dark">
<script nonce="${nonce}">
(()=>{
  const key="alex.appearance";
  const root=document.documentElement;
  function apply(value){
    root.dataset.theme=value==="light"||value==="dark"?value:"system";
    for(const radio of document.querySelectorAll(".appearance input")){
      radio.checked=radio.value===root.dataset.theme;
    }
  }
  function restore(){
    try { apply(localStorage.getItem(key)); } catch { apply(root.dataset.theme); }
  }
  restore();
  document.addEventListener("DOMContentLoaded",()=>apply(root.dataset.theme));
  document.addEventListener("change",e=>{
    if(!e.target.matches(".appearance input:checked"))return;
    apply(e.target.value);
    try { localStorage.setItem(key,root.dataset.theme); } catch {}
  });
  window.addEventListener("storage",e=>{if(e.key===key||e.key===null)restore()});
  window.addEventListener("pageshow",e=>{if(e.persisted)restore()});
})();
</script>
<style nonce="${nonce}">
:root{
  color-scheme:only light;
  --canvas:#f1f2ea;--surface:#fffefa;--field:#f3f5f1;--hover:#e5eee7;
  --ink:#183e36;--muted:#526e64;--border:#d3dfd6;--rule:#e3eae3;
  --accent:#135e50;--on-accent:#fff;--accent-hover:#12473d;
  --link:#106757;--soft:#e5f1e9;--soft-ink:#125443;--soft-border:#b7d7c5;
  --bubble:#eef1ec;--mine:#d9eee3;--qq:#406995;--scroll:#cedbd3;
  --gold:#79571f;--sand:#f8eed9;--focus:#b67c2f;--match:#ffdd94;
  --danger:#993821;--danger-bg:#fbe9df;--inactive:#718078;
  --shade:#1738390e;--veil:#173c3338;
}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){${dark}}}
:root[data-theme="dark"]{${dark}}
html{background:var(--canvas);color:var(--ink);accent-color:var(--accent)}
a{color:var(--link)}
::placeholder{color:var(--muted);opacity:1}
option{background:var(--surface);color:var(--ink)}
dialog{color-scheme:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--border);padding:clamp(16px,4vw,24px);border-radius:20px;width:min(92%,420px);box-shadow:0 18px 56px var(--shade)}
dialog::backdrop{background:var(--veil);backdrop-filter:blur(3px)}
.appearance{display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:4px;max-width:360px;min-width:0;margin:0 auto 20px;background:var(--field);border:1px solid var(--border);padding:4px;border-radius:14px}
.appearance label{position:relative;display:block;margin:0;padding:0;cursor:pointer}
.appearance input[type=radio]{position:absolute;z-index:1;inset:0;opacity:0;width:100%;height:100%;margin:0;padding:0;cursor:pointer}
.appearance span{display:flex;align-items:center;justify-content:center;gap:6px;border-radius:10px;min-height:38px;font-size:14px;font-weight:600;color:var(--muted);white-space:nowrap}
.appearance label:hover span{background:var(--hover)}
.appearance input:checked+span{background:var(--accent);color:var(--on-accent)}
.appearance input:focus-visible+span{outline:2px solid var(--focus);outline-offset:2px}
@media(max-width:370px){.appearance span{font-size:13px;gap:3px}.appearance svg{width:14px}}
@media(forced-colors:active){.appearance input:checked+span{outline:2px solid Highlight}}
</style>`;
}

export const appearancePicker = `<div class="appearance" role="radiogroup" aria-label="外观模式">` + [
  ["system","跟随系统","M3 4h18v12H3z M12 16v4 M8 20h8"],
  ["light","浅色","M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5"],
  ["dark","深色","M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"]
].map(([value,label,path])=>`<label><input type="radio" name="appearance" value="${value}"><span><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${path}"/></svg>${label}</span></label>`).join("") + "</div>";
