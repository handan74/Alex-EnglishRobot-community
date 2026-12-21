// Only apply at the creation of a new channel. An upgrade must preserve user choices.
export function firstRun(env) {
  return env.ALEX_EDITION==="community" ? {
    memoryOff:true, learningOff:true, paused:true, visionOff:true, voiceOff:true,
    stickersOff:true, speechMode:"manual", naturalSpeech:true
  } : {};
}
export {gettingStarted} from "./guide.js";
