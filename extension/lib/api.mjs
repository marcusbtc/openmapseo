const SCREEN = "/app/pre-analysis";
const TIMEOUT_MS = 8_000;

export function validOrigin(appOrigin) {
  let url;
  try {
    url = new URL(appOrigin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  return url.origin === appOrigin && !/(^|\.)(google|googleapis)\./.test(url.hostname);
}

export function analysisAddress(origin, { place, depth }) {
  return `${origin}${SCREEN}?${new URLSearchParams({ placeId: place, depth })}`;
}

export async function startAnalysis(server, { place, depth }, request = globalThis.fetch) {
  if (!validOrigin(server.origin)) throw new Error("invalid server address");
  const fallback = analysisAddress(server.origin, { place, depth });
  try {
    const response = await request(`${server.origin}/api/extension/start`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ place, depth, credits: server[depth] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = await response.json();
    const path = answer?.ok === true && typeof answer.openUrl === "string" ? answer.openUrl : "";
    return path.startsWith(`${SCREEN}?`) ? `${server.origin}${path}` : fallback;
  } catch {
    return fallback;
  }
}
