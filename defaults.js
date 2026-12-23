// Only apply at the creation of a new channel. An upgrade must preserve user choices.
export function firstRun(env) {
  return env.ALEX_EDITION==="community" ? {
    memoryOff:true, learningOff:true, paused:true,
    visionOff:env.ALEX_INITIAL_VISION!=="on",
    voiceOff:env.ALEX_INITIAL_AUDIO!=="on"||env.features?.audio===false,
    stickersOff:true, speechMode:"manual", naturalSpeech:true
  } : {};
}
export {gettingStarted} from "./guide.js";
