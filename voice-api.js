import { measure, httpError } from "./operations.js";
// Audio input uses Responses. Ordinary text and vision stay on Chat Completions.
export async function hear(env, messages, audioUrl, prompt, photo) {
  const [system, ...context] = messages;
  const content = [{ type: "input_audio", audio_url: audioUrl }];
  if (photo) content.push({ type: "input_image", image_url: photo });
  content.push({ type: "input_text", text: prompt });
  const body = {
    model: env.AUDIO_MODEL || env.MODEL, instructions: system.content,
    input: [...context, { role: "user", content }],
    store: false, reasoning: { effort: "low" }, max_output_tokens: 900
  };
  return measure(env,"listen",async report=>{
    const res = await fetch(env.API_BASE.replace(/\/$/, "") + "/responses", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(35000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.API_KEY },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw httpError(res.status,"audio_http_" + res.status);
    }
    const result = await res.json();
    report(result);
    const text = result.output_text || result.output?.filter(item => item.type === "message")
      .flatMap(item => item.content || []).filter(c => c.type === "output_text").map(c => c.text).join("\n");
    if (result.error || result.status === "incomplete" || !text?.trim()) throw new Error("audio_empty");
    return text.trim();
  });
}
