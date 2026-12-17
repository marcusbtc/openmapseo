export type ConfigWhatsapp = { url: string; instance: string; apiKey: string };

export type SearchForm = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export function readConfig(v: Record<string, unknown> | null | undefined): ConfigWhatsapp | null {
  const url = typeof v?.url === "string" ? v.url.trim().replace(/\/+$/, "") : "";
  const instance = typeof v?.instance === "string" ? v.instance.trim() : "";
  const apiKey = typeof v?.apiKey === "string" ? v.apiKey.trim() : "";
  if (!/^https?:\/\//i.test(url) || !instance || !apiKey) return null;
  return { url, instance, apiKey };
}

export function sendRequest(c: ConfigWhatsapp, number: string, text: string) {
  return {
    url: `${c.url}/message/sendText/${encodeURIComponent(c.instance)}`,
    init: {
      method: "POST",
      headers: { apikey: c.apiKey, "content-type": "application/json" },
      body: JSON.stringify({ number: number.replace(/\D/g, ""), text: text.slice(0, 4000) }),
    },
  };
}

export async function sendWhatsapp(search: SearchForm, c: ConfigWhatsapp, number: string, text: string): Promise<void> {
  const p = sendRequest(c, number, text);
  const r = await search(p.url, { ...p.init, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Evolution API respondeu ${r.status}: ${(await r.text()).slice(0, 160)}`);
}

export type WhatsappTestCode = "semResposta" | "chaveErrada" | "semInstancia" | "conectado" | "desconectado";

export async function testWhatsapp(search: SearchForm, c: ConfigWhatsapp): Promise<{ ok: boolean; codigo: WhatsappTestCode; estado?: string }> {
  const r = await search(`${c.url}/instance/connectionState/${encodeURIComponent(c.instance)}`, {
    method: "GET",
    headers: { apikey: c.apiKey },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!r) return { ok: false, codigo: "semResposta" };
  if (r.status === 401 || r.status === 403) return { ok: false, codigo: "chaveErrada" };
  if (r.status === 404) return { ok: false, codigo: "semInstancia" };
  let state = "";
  try {
    const j = JSON.parse(await r.text()) as { instance?: { state?: unknown }; state?: unknown };
    state = String(j.instance?.state ?? j.state ?? "");
  } catch {
  }
  if (state === "open") return { ok: true, codigo: "conectado" };
  return { ok: false, codigo: "desconectado", estado: state || "unknown" };
}
