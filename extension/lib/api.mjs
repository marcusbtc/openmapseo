const KEYS = new Set([
  "cid",
  "placeId",
  "latitude",
  "longitude",
  "search",
  "invite",
  "kgId",
  "depth",
  "hidePending",
  "url",
  "selector",
  "message",
  "version",
]);

const ITEM_KEYS = new Set(["name", "rating", "reviewCount", "category", "address", "phone", "website", "mapsLink", "cid", "placeId"]);
const ITEMS_MAX = 120;

export function validOrigin(appOrigin) {
  let url;
  try {
    url = new URL(appOrigin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password || url.search || url.hash) return false;
  const host = url.hostname;
  if (host === "google.com" || host.endsWith(".google.com") || host.endsWith(".googleapis.com")) return false;
  if (host.startsWith("google.") || host.includes(".google.")) return false;
  return true;
}

function valueOk(value) {
  if (value == null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;
  return !/<[a-z!/]/i.test(value);
}

function itemOk(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return false;
  return Object.entries(item).every(([key, value]) => ITEM_KEYS.has(key) && valueOk(value));
}

function itemsOk(items) {
  return Array.isArray(items) && items.length <= ITEMS_MAX && items.every(itemOk);
}

export function allowedBody(body) {
  if (body == null) return true;
  if (typeof body !== "object" || Array.isArray(body)) return false;
  for (const [key, value] of Object.entries(body)) {
    if (key === "items" ? !itemsOk(value) : !KEYS.has(key) || !valueOk(value)) return false;
  }
  return true;
}

export async function call(appOrigin, path, token, body, search = globalThis.fetch) {
  if (!validOrigin(appOrigin) || !allowedBody(body) || typeof token !== "string" || token === "") {
    return { ok: false, code: "origin" };
  }
  const base = new URL(appOrigin);
  const url = new URL(path, base);
  if (url.origin !== base.origin) return { ok: false, code: "origin" };
  let json = null;
  try {
    const response = await search(url.href, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    json = await response.json();
  } catch {
    json = null;
  }
  if (!json || typeof json !== "object") return { ok: false, code: "response" };
  return json;
}
