import { Archive } from "./archive.js";
import { historyLimit, otherSide } from "./dialogue.js";
import { expirePlans } from "./memory.js";
import { beijingDate } from "./profile.js";

// The two transports keep their own cursors, retries and credentials. Only the
// memory fields are projected into the same view during a serialized turn.
export const spaceKey=(key,raw)=>raw.space ? key+":"+raw.space : key;
const pageSize = 20;
const pageKey = (key, page) => "history:" + key + ":" + page;

// Keep the first page inline for legacy records. Store earlier versions on
// their original side to keep the two views separate if sharing is revoked.
const notePageSize = 64;
const noteKey = (key,page) => "notes:" + key + ":" + page;
async function readNotes(storage,key,raw) {
  const extra = await Promise.all((raw.notePages || []).map(page=>storage.get(noteKey(key,page))));
  if (extra.some(rows=>!Array.isArray(rows))) throw new Error("Missing memory page");
  return (raw.notes || []).concat(...extra);
}

export function splitNotes(state) {
  const rows = {WeChat:[],QQ:[]};
  for (const {past, ...note} of state.notes) {
    rows[note.origin || state.platform].push(note);
    for (const previous of past || []) {
      const origin = previous.origin || note.origin || state.platform;
      rows[origin].push({...previous,origin,id:note.id,kind:note.kind,link:note.link,former:true,expires:note.expires});
    }
  }
  return rows;
}

function combineNotes(sources) {
  const current = [], versions = new Map();
  for (const [origin,rows] of sources) for (const row of rows) {
    const n = {...row,origin};
    if (!n.former || !n.link) current.push(n);
    else {
      if (!versions.has(n.link)) versions.set(n.link,[]);
      versions.get(n.link).push(n);
    }
  }
  for (const n of current) {
    const previous = versions.get(n.link);
    if (!previous) continue;
    versions.delete(n.link);
    if (n.kind!=="manual") n.past = previous.sort((a,b)=>a.version-b.version)
      .map(({quote,date,origin,start,end,version})=>({quote,date,origin,start,end,version}));
  }
  for (const rows of versions.values()) {
    const last = rows.sort((a,b)=>a.version-b.version).pop();
    if (rows.length) last.past = rows;
    current.push(last);
  }
  return current;
}

export async function writeNotes(tx,key,record,rows) {
  const pages = [];
  record.notes = rows.slice(0,notePageSize);
  for (let i=notePageSize;i<rows.length;i+=notePageSize) {
    const page = i/notePageSize;
    const items = rows.slice(i,i+notePageSize);
    const name = noteKey(key,page);
    if (JSON.stringify(await tx.get(name))!==JSON.stringify(items)) await tx.put(name,items);
    pages.push(page);
  }
  for (const page of record.notePages || []) if (page>pages.length) await tx.delete(noteKey(key,page));
  record.notePages = pages;
}
async function readPages(storage, key, record, platform) {
  const pages = await Promise.all((record.pages || []).map(i => storage.get(pageKey(key, i))));
  return pages.flat().concat(record.history || []).map(m => ({ ...m, platform }));
}

export async function writePages(tx, key, raw, messages, previous) {
  // Stable page numbers mean only the tail and the evicted prefix change.
  const pages = new Map();
  let next = raw.nextMessage || 0;
  for (const m of messages.slice(-historyLimit)) {
    const index = m.index ?? next++;
    const page = Math.floor(index / pageSize);
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page).push({ ...m, index });
  }
  const changed = [];
  for (const i of raw.pages || []) if (!pages.has(i)) changed.push(tx.delete(pageKey(key,i)));
  for (const [i, items] of pages) {
    const old = previous.filter(m => Math.floor(m.index / pageSize) === i);
    if (old.length !== items.length || old.some((m,j)=>m.index !== items[j].index ||
        m.archiveKey !== items[j].archiveKey || m.turnId !== items[j].turnId)) {
      changed.push(tx.put(pageKey(key,i), items));
    }
  }
  await Promise.all(changed);
  raw.nextMessage = next;
  raw.pages = [...pages.keys()];
  raw.history = [];
  return [...pages.values()].flat();
}

export function cancelStale(raw) {
  delete raw.deletion;
  if (raw.pending) {
    raw.seen = raw.seen.concat(raw.pending.ids || [raw.pending.id]).slice(-200);
    delete raw.pending;
    delete raw.delivery;
  }
}

// Transport credentials, cursors, active flags, delivery retries and native
// audio format stay on their own channel. Every user preference travels.
const common="paused time morningTime morningOff eveningOff voiceOff visionOff stickersOff wordImportUntil quietUntil lastCheckIn".split(" ");
function syncSettings(from,to){
  for (const name of common) {
    if(Object.hasOwn(from,name))to[name]=from[name];
    else delete to[name];
  }
}
export class Journal {
  constructor(storage, profiles, qq, enabled, binding) {
    this.storage = storage;
    this.profiles = profiles;
    this.qq = qq;
    this.enabled = enabled;
    this.binding = binding;
    this.queue = Promise.resolve();
    this.views = new WeakMap();
  }

  run(task) {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  async open(state, platform) {
    const key = platform === "QQ" ? this.qq.key : "state";
    const peerKey = platform === "QQ" ? "state" : this.qq?.key;
    const wx = platform === "WeChat" ? state : this.enabled && await this.storage.get("state");
    const qq = platform === "QQ" ? state : this.enabled && peerKey && await this.storage.get(peerKey);
    const cfg = this.qq?.config || {};
    const owner = cfg.owner || (cfg.pairCode && qq?.pairId === cfg.pairCode && qq?.owner);
    const grant = this.enabled && owner && await this.storage.get("profile");
    const linked = this.enabled && owner && qq?.owner === owner && wx?.binding === this.binding &&
      (this.profiles.single || (grant?.binding === this.profiles.binding && grant.qqBinding === this.profiles.qqBinding));
    const peer = linked ? (platform === "QQ" ? wx : qq) : undefined;
    const scope = this.profiles?.single ? this.profiles.binding : linked ? this.profiles.binding + this.profiles.qqBinding : platform;
    if(linked && this.profiles.single && qq.newChannel){
      qq.space=wx.space;qq.spaceBase=wx.spaceBase;
    }
    const local = await readPages(this.storage, spaceKey(key,state), state, platform);
    const other = peer ? await readPages(this.storage, spaceKey(peerKey,peer), peer, otherSide(platform)) : [];
    const profile = await this.profiles?.read(platform === "QQ");
    const notes = [];
    let next = Math.max(state.nextNoteId || 0, peer?.nextNoteId || 0);
    const used = new Set();
    const sources = peer ? [["WeChat", wx], ["QQ", qq]] : [[platform, state]];
    const rows = await Promise.all(sources.map(async ([origin,raw])=>{
      if ((raw.scope && raw.scope !== scope && !(this.profiles?.single&&!peer&&origin==="WeChat"&&raw.scope==="WeChat")) || (peer && !raw.scope && raw.deletion)) cancelStale(raw);
      return [origin,await readNotes(this.storage,spaceKey(origin==="QQ" ? this.qq.key : "state",raw),raw)];
    }));
    const combined = combineNotes(rows);
    for (const n of combined) next = Math.max(next,n.id);
    for (const n of combined) {
      const id = used.has(n.id) ? ++next : n.id;
      used.add(id);
      notes.push({ ...n, id });
    }
    // Revoke stale assistant paraphrases, retaining the owner's own words.
    const safe = (raw, entries) => {
      if ((raw.profileRevision && raw.profileRevision !== profile?.revision) || (raw.scope && raw.scope !== scope && !["QQ", "WeChat"].includes(raw.scope))) {
        cancelStale(raw);
        return entries.filter(m => m.role === "user");
      }
      return entries;
    };
    const history = safe(state, local).concat(peer ? safe(peer, other) : [])
      .sort((a,b) => (a.at || 0) - (b.at || 0) || a.platform.localeCompare(b.platform));
    // A new QQ binding has no independent preference. Only inherit settings
    // after the owner explicitly opts into a shared profile. Otherwise the
    // default 'off' would erase previously enabled WeChat history on save.
    if (linked && this.profiles.single) syncSettings(wx,qq);
    if (linked && qq.newChannel) {
      qq.memoryOff=!!wx.memoryOff;
      qq.learningOff=!!wx.learningOff;
      delete qq.newChannel;
    }
    const memoryOff = !!(state.memoryOff || peer?.memoryOff);
    state.learningOff=!!(state.learningOff||peer?.learningOff);
    Object.assign(state, { platform, scope, shared: !!peer, history: memoryOff ? [] : history,
      notes: notes.sort((a,b) => a.id - b.id), nextNoteId: next, memoryOff, profileRevision: profile?.revision });
    expirePlans(state, beijingDate());
    delete state.deletion;
    if (peer) delete peer.deletion;
    let archive;
    if (this.storage.sql && this.profiles && wx?.binding===this.binding && (linked || platform==="WeChat")) {
      try {
        const identity = linked ? scope : this.profiles.binding;
        archive = new Archive(this.storage,spaceKey(identity,wx));
      } catch { console.warn("Archive unavailable"); }
    }
    this.views.set(state, { key, peer, peerKey, local, other, history: state.history, archive });
    return memoryOff ? undefined : profile;
  }

  async save(state, mutation) {
    const view = this.views.get(state);
    const { key, peer, peerKey, local, other } = view;

    const rows = splitNotes(state);
    const save = async (tx, target, record, platform, previous) => {
      const messages = state.history.filter(m => m.platform === platform);
      const pageTarget=spaceKey(target,record);
      await writeNotes(tx,pageTarget,record,rows[platform]);
      record.nextNoteId = state.nextNoteId;
      record.memoryOff = state.memoryOff;
      record.learningOff=state.learningOff;
      record.profileRevision = state.profileRevision;
      record.scope = this.profiles?.single&&!peer&&platform==="WeChat"?"WeChat":state.scope;
      record.shared = state.shared;
      const stored = await writePages(tx, pageTarget, record, messages, previous);
      await tx.put(target, record);
      return stored;
    };
    const {raw,remote,left,right} = await this.storage.transaction(async tx => {
      if (mutation) await mutation(tx);
      const raw = { ...state }, remote = peer && { ...peer };
      if(remote){
        if(raw.wordImportUntil)remote.wordImportUntil=raw.wordImportUntil;
        else delete remote.wordImportUntil;
      }
      if(remote && this.profiles.single)syncSettings(raw,remote);
      const left = await save(tx, key, raw, state.platform, local);
      const right = remote ? await save(tx, peerKey, remote, otherSide(state.platform), other) : [];
      return { raw, remote, left, right };
    });
    // Subsequent checkpoints for this turn must compare against committed pages.
    state.history = left.concat(right).sort((a,b) => (a.at || 0) - (b.at || 0) || a.platform.localeCompare(b.platform));
    this.views.set(state, { ...view, peer: remote, history: state.history, local: left, other: right });
    Object.assign(state, { pages: raw.pages, notePages:raw.notePages, nextMessage: raw.nextMessage });
  }
}
