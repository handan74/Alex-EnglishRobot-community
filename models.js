export async function listModels(base, key) {
  const response = await fetch(base + "/models", {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(12000),
    redirect: "error"
  });
  if (response.status === 401) throw new Error("HTTP 401，服务商拒绝了密钥。请检查所选站点和令牌。");
  if (!response.ok) return [];
  const result = await response.json();
  const names = Array.isArray(result.data) ? result.data.map(item => item?.id) : [];
  return [...new Set(names.filter(name =>
    typeof name === "string" && /^[a-z0-9][a-z0-9_.:/-]{0,119}$/i.test(name)
      && !/image|audio|transcribe|realtime|tts|embedding/i.test(name)
  ))].sort();
}
