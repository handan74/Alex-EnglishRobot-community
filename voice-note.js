import { Buffer } from "node:buffer";
import { encode } from "silk-wasm";
import { Decoder } from "minimp3-wasm";
import compiled from "#mp3-codec";

const tooLong = () => Object.assign(Error("Use a file for this duration"), {code:"NOTE_TOO_LONG"});

// Only TTS outputs enter this decoder. Each request owns its Wasm memory.
export async function voiceNote(mp3) {
  if (mp3.length < 12 || mp3.length > 4 * 1024 * 1024) throw Error("Invalid speech size");
  const decoder = new Decoder(new WebAssembly.Instance(compiled).exports, mp3);
  // The seek estimate adds fractional frame durations. Check exact sample
  // count after decoding so floating-point drift can't reject exactly 60 s.
  if (decoder.duration >= 61) throw tooLong();
  if (!(decoder.duration > 0)) throw Error("Invalid MP3");
  const { pcm, samplingRate, numChannels, duration } = decoder.decode(61);
  if (duration > 60) throw tooLong();
  if (!(duration > 0) || ![1, 2].includes(numChannels) ||
      samplingRate < 8000 || samplingRate > 48000) throw Error("Invalid MP3");

  // Downmix and resample to mono 16 kHz. Pad to a full 20 ms SILK frame so
  // the end of a short word isn't clipped.
  const step = samplingRate / 16000;
  const samples = Math.floor(pcm.length * 16000 / (numChannels * samplingRate));
  const mono = new Int16Array(Math.ceil(samples / 320) * 320);
  for (let i = 0; i < samples; i++) {
    const start = i * step, end = (i + 1) * step;
    let sum = 0;
    for (let j = Math.floor(start); j < end; j++) {
      const x = numChannels === 1 ? pcm[j] : (pcm[2*j] + pcm[2*j+1]) / 2;
      sum += x * (Math.min(j+1,end) - Math.max(j,start));
    }
    mono[i] = Math.round(sum / step);
  }
  const result = await encode(mono, 16000);
  const bytes = Buffer.from(result.data);
  if (bytes[0] !== 2 || bytes.toString("ascii",1,10) !== "#!SILK_V3" ||
      result.duration !== mono.length / 16) throw Error("Invalid voice note");
  return { bytes, duration: result.duration };
}
