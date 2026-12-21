import { createHash } from "node:crypto";

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

// WeChat indexes occurrences of boundary strings, not character offsets.
function locate(text, token, index, offset) {
  if (typeof token !== "string" || !token || !Number.isInteger(index) || index < 0) return -1;
  for (let i = 0; i <= index; i++) {
    const pos = text.indexOf(token, offset);
    if (pos < 0 || i === index) return pos;
    offset = pos + token.length;
  }
}

function selectedText(text, partial) {
  const { start, end, startindex, endindex, quotemd5 } = partial;
  const from = locate(text, start, startindex, 0);
  if (from < 0) return;
  // Clients count the end globally or relative to the start. Verify when possible.
  for (const offset of [0, from + start.length]) {
    const to = locate(text, end, endindex, offset);
    if (to < from) continue;
    const selection = text.slice(from, to + end.length);
    if (!quotemd5 || createHash("md5").update(selection).digest("hex") === clean(quotemd5).toLowerCase()) {
      return selection;
    }
  }
}

export const missingPhoto = "I couldn't open the photo you quoted. It may have expired. Could you resend the original photo?";
const missingText = "I couldn't see the message you quoted. Could you paste it here?";

// Only inspect the immediate quote. Never pass its raw payload to a model or storage.
export function readQuote(ref, history) {
  const item = ref.message_item;
  const ids = [clean(ref.svr_id), clean(item?.msg_id)].filter(Boolean);
  const prior = history.find(m => ids.includes(m.id) || ids.includes(m.itemId));
  const title = clean(ref.title).slice(0, 1100);
  const type = item?.type || prior?.type;
  if (type === 2) {
    if (!item?.image_item?.media) return { error: missingPhoto };
    return { image: item.image_item, context: { photo: true, title: title || undefined } };
  }
  if (type === 4 || type === 5) return { error: "I can't open quoted files or videos yet. Could you send a screenshot or paste the text?" };
  const voice = type === 3;
  const inline = voice ? item?.voice_item?.text : item?.text_item?.text;
  const body = clean(inline) ? inline : prior?.content;
  if (!body && voice) return { error: "There's no transcript for that voice note. Could you type it out for me?" };
  if (!body && /^\[(图片|照片|image|photo)\]$/i.test(title)) return { error: missingPhoto };
  if (!body && (!title || /[：:]$/.test(title))) return { error: missingText };
  const selected = ref.partial_text && selectedText(body || title, ref.partial_text);
  if (ref.partial_text && !selected) return { error: "I couldn't find the part you selected. Could you paste just that bit here?" };
  return { context: {
    author: prior?.role,
    transcript: voice || undefined,
    title: !selected && title && title !== body ? title : undefined,
    text: (selected || body)?.trim().slice(0, 1100)
  } };
}
