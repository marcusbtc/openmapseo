import { nominatimTurn } from "./pace";

export type CityCenter = { latitude: number; longitude: number };

type Deps = { fetch: typeof fetch; contact: string; turn: () => Promise<void> };

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const TIMEOUT_MS = 6000;
const KNOWN = new Map<string, Promise<CityCenter | null>>();

function inRange(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export function centerFromAnswer(body: unknown): CityCenter | null {
  const first = Array.isArray(body) ? (body[0] as { lat?: unknown; lon?: unknown } | undefined) : undefined;
  if (!first) return null;
  const latitude = Number(first.lat);
  const longitude = Number(first.lon);
  return inRange(latitude, longitude) ? { latitude, longitude } : null;
}

async function lookUp(country: string, city: string, deps: Deps): Promise<CityCenter | null> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("city", city);
  url.searchParams.set("countrycodes", country.toLowerCase());
  await deps.turn();
  const response = await deps.fetch(url, {
    headers: { "User-Agent": `OpenMapSEO (${deps.contact})`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`geocode ${response.status}`);
  return centerFromAnswer(await response.json());
}

export async function cityCenter(country: string, city: string, deps?: Partial<Deps>): Promise<CityCenter | null> {
  const name = city.trim();
  if (!name || !/^[A-Za-z]{2}$/.test(country)) return null;
  const key = `${country.toUpperCase()}|${name.toLowerCase()}`;
  let pending = KNOWN.get(key);
  if (!pending) {
    const using = { fetch: deps?.fetch ?? fetch, contact: deps?.contact ?? process.env.APP_URL ?? "self-hosted", turn: deps?.turn ?? nominatimTurn };
    pending = lookUp(country, name, using).catch(() => lookUp(country, name, using));
    KNOWN.set(key, pending);
    pending.catch(() => KNOWN.delete(key));
  }
  try {
    return await pending;
  } catch {
    return null;
  }
}

export function forgetCities(): void {
  KNOWN.clear();
}
