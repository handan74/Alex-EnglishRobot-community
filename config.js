// Deployment inputs are intentionally separate from credentials.
export const options = {
  nickname: "Alex",
  style: "warm, curious and relaxed",
  level: "adapt to your friend's English",
  profileOrigin: "",
  customDomain: false,
  shared: false,
  companion: false,
  think: false,
  speaking: false,
  workersAI: false,
  initialAudio: false,
  initialVision: false,
  audioModel: "",
  pdfModel: "",
  visionModel: "",
  imageModel: "disabled",
  speechModel: "disabled",
  voice: ""
};

export function validateOptions(values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw Error("Invalid settings");
  for (const [key,value] of Object.entries(values)) {
    if (!Object.hasOwn(options,key) || typeof value !== typeof options[key] ||
        (typeof value === "string" && (value.length>160 || value!==value.trim() || /[\x00-\x1f]/.test(value)))) throw Error("Invalid setting: "+key);
  }
  const s={...options,...values};
  if (["voice","audioModel","visionModel","imageModel","speechModel","pdfModel"].some(k=>/^(?:undefined|null)$/i.test(s[k]))) throw Error("Invalid media setting");
  if (!/^[A-Za-z][A-Za-z'-]{0,19}$/.test(s.nickname)) throw Error("Invalid chat name");
  if (s.profileOrigin && !/^https:\/\/[a-z0-9.-]+$/.test(s.profileOrigin)) throw Error("Use an HTTPS origin without a path");
  if(s.customDomain&&!s.profileOrigin)throw Error("Missing private origin");
  if ((s.shared && !s.profileOrigin) || ((s.companion || s.speaking) && !s.profileOrigin) || (s.think && !s.companion)) throw Error("Check dependencies between features");
  if (!s.imageModel || !s.speechModel || (!s.workersAI && [s.speechModel,s.imageModel].some(v=>v.startsWith("@cf/")))) throw Error("Check media settings");
  return s;
}

export function makeConfig(input={}) {
  const s=validateOptions(input);
  const flag=value=>value?"on":"off";
  return {
    name:"alex-local-template",main:"worker.js",
    build:{command:"node build-silk.mjs"},alias:{"silk-wasm":"./.wrangler/silk/decoder.js"},
    compatibility_date:"2026-06-01",compatibility_flags:["nodejs_compat"],
    ...(s.workersAI?{ai:{binding:"AI"}}:{}),
    workers_dev:false,preview_urls:false,
    ...(s.customDomain?{routes:[{pattern:new URL(s.profileOrigin).hostname,custom_domain:true}]}:{}),
    vars:{
      ALEX_EDITION:"community", ALEX_CHAT_MODE:"natural", ALEX_NAME:s.nickname, ALEX_STYLE:s.style, ALEX_LEVEL:s.level,
      PROFILE_ORIGIN:s.profileOrigin, ALEX_MEMORY:s.shared?"shared":"separate",
      ALEX_COMPANION:flag(s.companion), ALEX_COMPANION_AI:flag(s.think), ALEX_SPEAKING:flag(s.speaking),
      ...(s.initialAudio?{ALEX_INITIAL_AUDIO:"on"}:{}),
      ...(s.initialVision?{ALEX_INITIAL_VISION:"on"}:{}),
      PDF_MODEL:s.pdfModel,AUDIO_MODEL:s.audioModel, VISION_MODEL:s.visionModel, IMAGE_MODEL:s.imageModel,
      TTS_MODEL:s.speechModel,TTS_VOICE:s.voice,TIME:"21:00"
    },
    triggers:{crons:["* * * * *"]},
    durable_objects:{bindings:[{name:"CHAT",class_name:"EnglishChat"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["EnglishChat"]}]
  };
}

export function validateTarget(target,accounts,secrets) {
  if (!/^[a-f0-9]{32}$/.test(target?.account) || !/^alex-[a-f0-9]{24}$/.test(target?.name) ||
      !/^INSTALL_[A-F0-9]{24}$/.test(target?.marker) || !accounts.some(a=>a.id===target.account))
    throw Error("Wrong account or installation file");
  if (secrets && ![target.marker,"WX_TOKEN","WX_ORIGIN","BINDING_ID","OWNER","API_KEY","MODEL","API_BASE"].every(k=>secrets.includes(k)))
    throw Error("Worker identity or credentials do not match");
  return target;
}

export {modelEndpoint} from "./services.js";
