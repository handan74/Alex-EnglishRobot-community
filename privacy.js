import { canLearn } from "./memory.js";
import { containsProfileCode } from "./profile.js";

// Run on the uncut message and immediate quote, before grouping or forwarding.
export function protect(input, original, fields, standaloneText=false) {
  const text=typeof original==="string"?original.trim():"";
  // Only an entire, unquoted text message can confirm a device. The bound
  // conversation still validates the request. Never batch or archive it.
  if(standaloneText&&!input.error&&input.text===text&&/^\/approve[ \t]+(?:[a-f0-9]{40}|[a-f0-9]{10})$/i.test(text)){
    input.noStore=true;
    return;
  }
  const all=[...fields,text].filter(v=>typeof v==="string");
  if (all.some(value=>containsProfileCode({text:value}))) {
    input.error="Keep your sign-in link and code private. Use them only on your private page.";
    input.noStore=true;
  } else if (all.some(value=>!canLearn(value))) input.noStore=true;
  if (!input.noStore && text.length>800) input.fullText=text.slice(0,8000);
  if (text.length>8000) input.clipped=true;
}
