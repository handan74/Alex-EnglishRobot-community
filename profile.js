import { createHash, randomBytes, randomInt } from "node:crypto";
import { safeProfileField } from "./memory.js";

const profileKey = "profile";
const authKey = "profile:auth";
const hash = value => createHash("sha256").update(value).digest("hex");
const minute = 60000;
const sessionSeconds = 30 * 60;
const cookie = "__Host-alex";
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newCode = () => "AX-" + Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)])
  .join("").match(/.{4}/g).join("-");
// The WeChat client supplies the copy control for a fenced text block.
const copyBlock = code => "\n\n```text\n" + code + "\n```\n\n";
const limits = { nickname: 40, english: 80, interests: 200, style: 200, about: 320, recent: 300 };

export function beijingDate(now = Date.now()) {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10);
}

// Cover the full link, its bare credential and quoted or URL-encoded links.
export function containsProfileCode(input) {
  return [input.text, input.quote?.context?.text, input.quote?.context?.title]
    .some(s => /\/approve\s+[0-9a-f]{10}|\/pair\s+[0-9a-f]{24}|ALX1[0-9a-f]{16,}|\bAX[- ]?[A-Z2-9]{4}[- ]?[A-Z2-9]{4}[- ]?[A-Z2-9]{4}\b/i.test(s || ""));
}

export function validate(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return;
  const clean = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(limits, key) || typeof value !== "string" || value.length > limits[key]) return;
    const text = value.trim();
    if (!safeProfileField(text) || containsProfileCode({ text })) return;
    if (text) clean[key] = text;
  }
  return clean;
}

function activeRecord(stored, binding) {
  if (stored?.binding !== binding) return { binding, fields: {}, revision: "" };
  return stored;
}

export function result(status, data = {}, token) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (token !== undefined) {
    headers["Set-Cookie"] = cookie + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + (token ? sessionSeconds : 0);
  }
  return Response.json(data, { status, headers });
}

export class ProfileStore {
  constructor(storage, env, qq) {
    this.storage = storage;
    this.origin = env.PROFILE_ORIGIN;
    this.sharedMemory = env.ALEX_MEMORY === "shared";
    this.allowQQ = env.ALEX_EDITION !== "community" || this.sharedMemory;
    this.binding = hash(JSON.stringify([env.BINDING_ID, env.OWNER]));
    // Only the same bound QQ identity can use a previously authorized profile.
    const cfg = qq?.config;
    this.qqBinding = cfg && hash(JSON.stringify([cfg.appId, cfg.owner || cfg.pairCode]));
    this.qq = cfg ? qq : undefined;
    this.single=env.ALEX_EDITION==="community" && (!!env.ALEX_INSTANCE || cfg?.single===true || (!cfg && !!env.PROFILE_ORIGIN));
    if(env.ALEX_INSTANCE)this.binding=hash(JSON.stringify(["instance",env.ALEX_INSTANCE]));
    if(this.single)this.sharedMemory=this.allowQQ=true;
  }

  // A paired chat alone is not a grant to administer the owner's web space.
  // Recheck the live pairing and saved grant when redeeming codes and sessions.
  async qqAccess(store, sender) {
    if (!this.qqBinding || !this.sharedMemory) return;
    const grant = await store.get(profileKey);
    if (!this.single && (grant?.binding !== this.binding || grant.qqBinding !== this.qqBinding)) return;
    const cfg = this.qq.config;
    const state = await store.get(this.qq.key);
    const owner = cfg.owner || (state?.pairId === cfg.pairCode && state?.owner);
    if (!owner || state?.owner !== owner || (sender !== undefined && sender !== owner)) return;
    return hash(JSON.stringify([this.qqBinding, owner]));
  }

  async validAuth(auth, store = this.storage) {
    return auth?.binding === this.binding && auth.expires > Date.now() &&
      (!auth.qqAccess || auth.qqAccess === await this.qqAccess(store));
  }

  async issuePrivateCode(verify, qqState) {
    let qqAccess;
    if (qqState) {
      if (qqState.owner) qqAccess = await this.qqAccess(this.storage, qqState.owner);
      if (!qqAccess) return "QQ access isn't enabled for this account. Send /setting in WeChat and check QQ sharing on your profile page.";
    }
    return verify ? this.issueVerification(qqAccess) : this.issue(qqAccess);
  }

  async issueVerification(qqAccess) {
    const auth = await this.storage.get(authKey);
    const request = auth?.challenge;
    if (!request || !auth.token || !await this.validAuth(auth) || request.expires <= Date.now()) {
      return "Start the action on your private page first, then send /verify here.";
    }
    const code = newCode();
    request.code = hash(code);
    request.qqAccess = qqAccess;
    await this.storage.put(authKey, auth);
    const action = "Confirm on your private page only: " + request.label;
    const warning = "This code works once, within 5 minutes of your request. Ignore it if you didn't start this.";
    if (qqAccess) return { code, instructions: action + "\n" + warning };
    return action + copyBlock(code) + warning;
  }

  async authorize(cookies, action, label, code) {
    const token = cookies.match(/(?:^|;\s*)__Host-alex=([a-f0-9]{64})(?:;|$)/)?.[1];
    const auth = await this.storage.get(authKey);
    if (!token || auth?.token !== hash(token) || !await this.validAuth(auth)) return 401;
    if (!action) return 200;
    const signature = hash(JSON.stringify(action));
    if (code === undefined) {
      auth.challenge = {signature, label, expires:Date.now()+5*minute, attempts:0};
      await this.storage.put(authKey, auth);
      return 202;
    }
    const current = auth.challenge;
    if (!current || current.signature !== signature || current.expires <= Date.now() ||
        (current.qqAccess && current.qqAccess !== await this.qqAccess(this.storage))) return 409;
    const valid = typeof code === "string" && current.code === hash(code.trim().toUpperCase());
    if (valid || ++current.attempts >= 5) delete auth.challenge;
    await this.storage.put(authKey,auth);
    return valid ? 200 : 403;
  }

  async issue(qqAccess) {
    // Only the link signs in. AX codes are reserved for /verify.
    const ticket = "ALX1" + randomBytes(24).toString("hex");
    await this.storage.put(authKey, { binding: this.binding, qqAccess,
      ticket: hash(ticket), expires: Date.now() + 5 * minute });
    return "Tap to sign in. This private link works once for 5 minutes. Don't share it.\n" +
      this.origin + "/profile#" + ticket;
  }

  // Age recent plans out of the prompt only. The editor retains the owner's original words.
  async read(qq = false) {
    const record = await this.storage.get(profileKey);
    if (record?.binding !== this.binding) return;
    if (qq && this.single && !await this.qqAccess(this.storage))return;
    if (qq && !this.single && (!this.allowQQ || !this.qqBinding || record.qqBinding !== this.qqBinding)) return;
    if (record.fields.recent && Date.parse(beijingDate()) - Date.parse(record.recentDate) >= 14 * 86400000) {
      const { recent, ...fields } = record.fields;
      if (Object.keys(fields).length) return { revision: record.revision + ".past", fields };
      return;
    }
    if (Object.keys(record.fields).length) {
      return { revision: record.revision, fields: record.fields, recentDate: record.recentDate };
    }
  }

  async handle(path, body, cookies) {
    const token = cookies.match(/(?:^|;\s*)__Host-alex=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token && path !== "login") return result(401);
    let digest;
    if (path === "login") {
      if (typeof body?.ticket !== "string" || body.code !== undefined ||
          !/^ALX1[0-9a-f]{48}$/.test(body.ticket)) return result(401);
      digest = hash(body.ticket);
    }
    // Resolve the channel outside the retryable transaction. No QQ content enters the profile.
    const qqReady = this.allowQQ && (path === "read" || path === "save") && Boolean(this.qq?.config.owner ||
      (this.qq && (await this.qq.load()).owner));
    return this.storage.transaction(async tx => {
      const auth = await tx.get(authKey);
      if (!await this.validAuth(auth, tx)) return result(401);
      if (path === "login") {
        if (auth.ticket !== digest) {
          if (auth.ticket) {
            auth.attempts = (auth.attempts || 0) + 1;
            if (auth.attempts >= 5) await tx.delete(authKey);
            else await tx.put(authKey, auth);
          }
          return result(401);
        }
        const session = randomBytes(32).toString("hex");
        const expires = Date.now() + sessionSeconds * 1000;
        await tx.put(authKey, { binding: this.binding, qqAccess: auth.qqAccess, token: hash(session), expires });
        return result(200, {}, session);
      }
      if (auth.token !== hash(token)) return result(401);
      if (path === "logout") {
        await tx.delete(authKey);
        return result(200, {}, "");
      }
      const today = beijingDate();
      const old = await tx.get(profileKey);
      let record = activeRecord(old, this.binding);
      if (record !== old && old) await tx.put(profileKey, record);
      if (path === "save" || path === "delete") {
        if (body?.revision !== record.revision) return result(409);
        const fields = path === "delete" ? {} : validate(body.fields);
        if (!fields || (path === "save" && (!Object.keys(fields).length || typeof body.shareQQ !== "boolean"))) return result(400);
        if (path === "save" && body.shareQQ && !qqReady) return result(409);
        const recentDate = fields.recent && (fields.recent === record.fields.recent ? record.recentDate : today);
        const qqBinding = this.single ? this.qqBinding : path === "save" && body.shareQQ ? this.qqBinding : undefined;
        if (JSON.stringify(fields) !== JSON.stringify(record.fields) || qqBinding !== record.qqBinding) {
          record = { binding: this.binding, revision: crypto.randomUUID(), fields, recentDate, qqBinding };
          await tx.put(profileKey, record);
          if (!qqBinding && auth.qqAccess) {
            await tx.delete(authKey);
            return result(200, { revoked: true }, "");
          }
          if (!qqBinding && auth.challenge?.qqAccess) {
            delete auth.challenge;
            await tx.put(authKey, auth);
          }
        }
      }
      return result(200, {
        fields: record.fields, revision: record.revision, recentDate: record.recentDate, expires: auth.expires,
        single:!!this.single, qqReady, sharedMemory: this.sharedMemory, shareQQ: qqReady && (this.single || record.qqBinding === this.qqBinding)
      });
    });
  }
}
