// Workers import the precompiled module directly. Node tests load the same bytes.
import { readFileSync } from "node:fs";
export default new WebAssembly.Module(readFileSync(new URL(import.meta.resolve("minimp3-wasm/dist/decoder.opt.wasm"))));
