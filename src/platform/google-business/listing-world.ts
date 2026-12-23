type Json = Record<string, unknown>;

export type GoogleCall = { method: string; host: string; path: string; body: Json | null };

const MASK_ROOTS: Record<string, string> = { "profile.description": "profile", "openInfo.status": "openInfo" };

export function bakery(id: string, title: string): Json {
  return {
    name: `locations/${id}`,
    title,
    phoneNumbers: { primaryPhone: "(11) 4000-1000" },
    websiteUri: "https://bakery.example",
    storefrontAddress: { regionCode: "BR", addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP" },
    categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" } },
    regularHours: { periods: [{ openDay: "MONDAY", openTime: { hours: 8 }, closeDay: "MONDAY", closeTime: { hours: 18 } }] },
    profile: { description: `${title} bakes bread every day.` },
    openInfo: { status: "OPEN" },
    serviceItems: [{ freeFormServiceItem: { category: "categories/gcid:bakery", label: { displayName: "Bread", description: "Baked at dawn" } } }],
  };
}

export function fakeGoogle(locations: Record<string, Json>) {
  const state = { locations: structuredClone(locations), failPatch: null as null | { status: number; body: unknown }, calls: [] as GoogleCall[] };
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  function patchLocation(id: string, mask: string, body: Json | null): Response {
    const location = state.locations[id];
    if (!location) return respond(404, { error: { message: "not found" } });
    if (state.failPatch) return respond(state.failPatch.status, state.failPatch.body);
    for (const part of mask.split(",")) {
      const key = MASK_ROOTS[part] ?? part;
      if (body && key in body) location[key] = body[key];
      else delete location[key];
    }
    return respond(200, location);
  }

  function info(method: string, where: string, search: URLSearchParams, body: Json | null): Response {
    const match = where.match(/^\/locations\/([\w-]+)(\/attributes|:getGoogleUpdated)?$/);
    const location = match ? state.locations[match[1]] : undefined;
    if (!match || !location) return respond(404, { error: { message: "not found" } });
    if (method === "PATCH" && !match[2]) return patchLocation(match[1], search.get("updateMask") ?? "", body);
    if (match[2] === "/attributes") return respond(200, { name: `locations/${match[1]}/attributes`, attributes: [] });
    if (match[2] === ":getGoogleUpdated") return respond(200, { location, diffMask: "", pendingMask: "" });
    return respond(200, { ...location, metadata: { hasGoogleUpdated: false } });
  }

  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? "GET";
    const parsed = new URL(url);
    const where = parsed.pathname.replace(/^\/v\d+/, "");
    const body = init.body ? (JSON.parse(String(init.body)) as Json) : null;
    state.calls.push({ method, host: parsed.host, path: `${where}${parsed.search}`, body });
    if (parsed.host === "mybusinessbusinessinformation.googleapis.com") return info(method, where, parsed.searchParams, body);
    if (parsed.host === "mybusinessverifications.googleapis.com") return respond(200, { hasVoiceOfMerchant: true });
    if (parsed.host === "mybusiness.googleapis.com") return respond(200, { reviews: [] });
    if (parsed.host === "oauth2.googleapis.com") return respond(200, { expires_in: "3600" });
    return respond(404, { error: { message: "not found" } });
  }

  const patches = () => state.calls.filter((c) => c.method === "PATCH");
  const touched = () => [...new Set(state.calls.map((c) => c.path.match(/locations\/([\w-]+)/)?.[1]).filter((id): id is string => !!id))];
  return { state, handler, patches, touched };
}
