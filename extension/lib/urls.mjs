const HOST = /^(?:www\.|maps\.)?google\.(?:com|com\.br|com\.py|com\.ar|pt|es|com\.mx)$/;

export function readUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const kind = kindOf(url);
  if (!kind) return null;

  let text = url.href;
  try {
    text = decodeURIComponent(url.href);
  } catch {
    text = url.href;
  }

  const cidQuery = url.searchParams.get("cid") || url.searchParams.get("ludocid");
  let cid = cidQuery && /^[0-9]+$/.test(cidQuery) ? cidQuery : null;
  const hex = text.match(/!1s(0x[0-9a-f]+:0x([0-9a-f]+))/i);
  const featureId = hex ? hex[1].toLowerCase() : null;
  if (!cid && hex) cid = BigInt(`0x${hex[2]}`).toString(10);

  let placeId = null;
  const query = url.searchParams.get("q") ?? url.searchParams.get("query") ?? "";
  const queryNode = query.match(/place_id:([A-Za-z0-9_-]+)/);
  if (queryNode) placeId = queryNode[1];
  const direct = url.searchParams.get("query_place_id");
  if (direct && /^[A-Za-z0-9_-]+$/.test(direct)) placeId = direct;
  const dataNode = text.match(/!1s(ChI[A-Za-z0-9_-]+)/);
  if (!placeId && dataNode) placeId = dataNode[1];

  const pin = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const latitude = pin ? Number(pin[1]) : null;
  const longitude = pin ? Number(pin[2]) : null;

  const path = decodeURIComponent(url.pathname);
  const name = path.match(/\/maps\/place\/([^/]+)/);
  const label = name && name[1] !== "data" ? name[1].replaceAll("+", " ") : null;

  const camera = path.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  const centerLat = camera ? Number(camera[1]) : null;
  const centerLng = camera ? Number(camera[2]) : null;
  const term = path.match(/\/maps\/search\/([^/@]+)/);

  let search = null;
  if (kind === "search") search = url.searchParams.get("q");
  else if (term) search = term[1].replaceAll("+", " ").trim() || null;
  else if (query && !query.startsWith("place_id:")) search = query;

  const kg = text.match(/[?&]kgmid=([^&]+)/);
  const kgId = kg ? kg[1] : null;

  return { kind: kind, cid, placeId, latitude, longitude, label: label, search: search, kgId, featureId, centerLat: centerLat, centerLng: centerLng };
}

function kindOf(url) {
  if (url.hostname === "business.google.com") return "owner";
  if (!HOST.test(url.hostname)) return null;
  const maps = url.hostname.startsWith("maps.") || url.pathname === "/maps" || url.pathname.startsWith("/maps/");
  if (maps && url.pathname.includes("/place/")) return "profile";
  if (maps) return "list";
  if (url.pathname === "/search" || url.pathname.startsWith("/search/")) return "search";
  return null;
}
