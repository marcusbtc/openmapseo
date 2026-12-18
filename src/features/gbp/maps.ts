export type MapsHint = {
  cid: string | null;
  placeId: string | null;
  name: string | null;
  latitude: number | null;
  longitude: number | null;
};

const EMPTY_LIST: MapsHint = { cid: null, placeId: null, name: null, latitude: null, longitude: null };

function ehGoogle(host: string): boolean {
  return /^(?:[a-z0-9-]+\.)*google\.(?:com|com\.[a-z]{2}|[a-z]{2})$/.test(host);
}

function hostMaps(url: URL): boolean {
  const host = url.hostname;
  const path = url.pathname;
  if (host === "maps.app.goo.gl" || host === "g.page" || host.endsWith(".g.page")) return true;
  if ((host === "goo.gl" || host.endsWith(".goo.gl")) && path.startsWith("/maps")) return true;
  if (/^maps\.google\.(?:com|com\.[a-z]{2}|[a-z]{2})$/.test(host)) return true;
  if (!ehGoogle(host)) return false;
  return path === "/maps" || path.startsWith("/maps/") || url.searchParams.has("cid");
}

export function queryName(name: string, hint: MapsHint | null): string | null {
  const typed = name.trim();
  if (typed.length >= 2) return typed;
  const doLink = hint?.name?.trim() ?? "";
  if (doLink.length >= 2) return doLink;
  return null;
}

function cidOfFeature(feature: string | null): string | null {
  const second = feature?.match(/^0x[0-9a-f]{1,16}:(0x[0-9a-f]{1,16})$/i)?.[1];
  if (!second) return null;
  const cid = BigInt(second);
  return cid > BigInt(0) ? cid.toString() : null;
}

export function readMapsLink(raw: string): MapsHint | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!hostMaps(url)) return null;

  const hint: MapsHint = { ...EMPTY_LIST };
  const featureCid = cidOfFeature(url.searchParams.get("ftid") ?? decodeURIComponent(url.pathname).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? null);
  if (featureCid) hint.cid = featureCid;
  const cid = url.searchParams.get("cid");
  if (cid && /^[0-9]+$/.test(cid)) hint.cid = cid;

  const q = url.searchParams.get("q") ?? url.searchParams.get("query") ?? "";
  const place = q.match(/place_id:([A-Za-z0-9_-]+)/);
  if (place) hint.placeId = place[1];
  const direct = url.searchParams.get("query_place_id");
  if (direct && /^[A-Za-z0-9_-]+$/.test(direct)) hint.placeId = direct;

  const path = decodeURIComponent(url.pathname);
  const name = path.match(/\/maps\/place\/([^/]+)/);
  if (name && name[1] !== "data") hint.name = name[1].replace(/\+/g, " ");

  const coord = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ?? url.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (coord) {
    hint.latitude = Number(coord[1]);
    hint.longitude = Number(coord[2]);
  }
  return hint;
}
