// Keep the old time and lastDaily fields for the evening slot. If the
// original check-in was before noon, its attempt date goes with it.
export function ensureSchedule(state, initialTime) {
  if (state.morningTime) return;
  const original = state.time || initialTime || "21:00";
  if (original < "12:00") {
    state.morningTime = original;
    state.lastMorning = state.lastDaily || "";
    state.time = "21:00";
    state.lastDaily = "";
  } else {
    state.morningTime = "08:00";
    state.time = original;
  }
}

export function scheduleLabel(state) {
  if (!state.paused && state.morningOff) return state.time + " Beijing time (morning off)";
  if (!state.paused && state.eveningOff) return state.morningTime + " Beijing time (evening off)";
  return state.morningTime + " and " + state.time + " Beijing time";
}

// Apply this owner's rollout once. Subsequent chat and web choices win.
export function setupSpeech(state,platform,mode){
  if(mode!=="natural" || state.naturalSpeech)return;
  state.speechMode=platform==="QQ"?"auto":"manual";
  state.naturalSpeech=true;
}

export function preferences(raw, initialTime, platform, mode) {
  const state = { ...raw };
  setupSpeech(state,platform,mode);
  ensureSchedule(state, initialTime);
  return {
    ...(mode==="natural"?{speech:state.speechMode||"manual"}:{}),
    morningTime: state.morningTime, eveningTime: state.time,
    morning: !state.paused && !state.morningOff, evening: !state.paused && !state.eveningOff,
    voice: !state.voiceOff, vision: !state.visionOff, stickers: !state.stickersOff
  };
}

export function applyPreferences(state, values, initialTime, mode) {
  if (!values || typeof values.morningTime !== "string" || typeof values.eveningTime !== "string" ||
      !/^(?:0\d|1[01]):[0-5]\d$/.test(values.morningTime) ||
      !/^(?:1[2-9]|2[0-3]):[0-5]\d$/.test(values.eveningTime) ||
      !["morning","evening","voice","vision","stickers"].every(k => typeof values[k] === "boolean") ||
      (mode==="natural" && !["manual","replies","auto"].includes(values.speech))) {
    throw new RangeError();
  }
  ensureSchedule(state, initialTime);
  state.morningTime = values.morningTime;
  state.time = values.eveningTime;
  state.paused = !values.morning && !values.evening;
  state.morningOff = !values.morning;
  state.eveningOff = !values.evening;
  state.voiceOff = !values.voice;
  state.visionOff = !values.vision;
  state.stickersOff = !values.stickers;
  if(mode==="natural"){
    state.speechMode=values.speech;
    state.naturalSpeech=true;
  }
}
