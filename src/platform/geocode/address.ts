import { centerFromAnswer, type CityCenter } from "./city";
import { nominatimTurn } from "./pace";

export type AddressLookup = { status: "found"; center: CityCenter } | { status: "empty" } | { status: "failed" };

type Deps = { fetch: typeof fetch; contact: string; turn: () => Promise<void> };

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const TIMEOUT_MS = 6000;
const ADDRESS_LIMIT = 300;
const KNOWN = new Map<string, Promise<CityCenter | null>>();

function clean(address: string): string {
  return [...address.trim().replace(/\s+/g, " ")].slice(0, ADDRESS_LIMIT).join("");
}

async function lookUp(address: string, deps: Deps): Promise<CityCenter | null> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", address);
  await deps.turn();
  const response = await deps.fetch(url, {
    headers: { "User-Agent": `OpenMapSEO (${deps.contact})`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`geocode ${response.status}`);
  return centerFromAnswer(await response.json());
}

export async function addressLookup(address: string, deps?: Partial<Deps>): Promise<AddressLookup> {
  const text = clean(address);
  if (!text) return { status: "empty" };
  const key = text.toLowerCase();
  let pending = KNOWN.get(key);
  if (!pending) {
    const using = { fetch: deps?.fetch ?? fetch, contact: deps?.contact ?? process.env.APP_URL ?? "self-hosted", turn: deps?.turn ?? nominatimTurn };
    pending = lookUp(text, using).catch(() => lookUp(text, using));
    KNOWN.set(key, pending);
    pending.catch(() => KNOWN.delete(key));
  }
  try {
    const center = await pending;
    return center ? { status: "found", center } : { status: "empty" };
  } catch {
    return { status: "failed" };
  }
}

export async function addressCenter(address: string, deps?: Partial<Deps>): Promise<CityCenter | null> {
  const answer = await addressLookup(address, deps);
  return answer.status === "found" ? answer.center : null;
}

export function forgetAddresses(): void {
  KNOWN.clear();
}
