// Older messages have no source links. Match the complete note, never just a
// topic or keyword. Keep short ambiguous fragments from erasing other chats.
function normalize(text) {
  return text.normalize("NFKC").toLowerCase().replace(/’/g, "'")
    .replace(/\s+/gu, " ").trim().replace(/[.!。！]+$/u, "");
}

function matchesNote(note) {
  const phrase = normalize(note.quote);
  const word = /[\p{Script=Latin}\p{Number}_]/u;
  return message => {
    if (note.link && message.noteLinks?.includes(note.link)) return true;
    const value = normalize(message.content || "");
    if (!phrase) return false;
    if (value === phrase) return true;
    if (phrase.length < 3 && !/^[\p{Script=Han}]{2}$/u.test(phrase)) return false;
    for (let i = value.indexOf(phrase); i >= 0; i = value.indexOf(phrase, i + 1)) {
      if (word.test(phrase[0]) && word.test(value[i-1] || "")) continue;
      if (word.test(phrase.at(-1)) && word.test(value[i + phrase.length] || "")) continue;
      return true;
    }
    return false;
  };
}

// record() stamps one turn with one time. Keep the two channels separate even
// for identical timestamps. Undated legacy replies follow the preceding user.
export function relatedMessages(history, note) {
  const matches = matchesNote(note);
  const remove = new Set();
  let turn = [];
  function finish() {
    const hits = turn.filter(matches);
    if (!hits.length) return;
    const userHit = hits.some(m => m.role === "user");
    for (const m of turn) {
      if (!userHit || m.role === "assistant" || hits.includes(m)) remove.add(m);
    }
  }
  for (const m of history) {
    const prev = turn.at(-1);
    if (prev && (m.platform !== prev.platform || m.at !== prev.at || (!m.at && m.role === "user"))) {
      finish();
      turn = [];
    }
    turn.push(m);
  }
  finish();
  return remove;
}

export function relatedPending(pending, note) {
  if (!pending) return false;
  const matches = matchesNote(note);
  const reply = pending.reply;
  return pending.incoming?.some(matches) || matches({ content: reply.text }) ||
    (reply.notes || [reply.note]).some(n => n && (n.replace === note.id || matches({ content: n.quote })));
}
