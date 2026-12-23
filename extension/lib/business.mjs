const HOST = /^(?:www\.|maps\.)?google\.(?:com|com\.br|com\.py|com\.ar|pt|es|com\.mx)$/;
const PLACE_ID = /^[A-Za-z0-9_-]{8,200}$/;
const CID = /^[1-9]\d{7,19}$/;

export function readBusiness(doc) {
  const url = googleUrl(doc.location?.href);
  if (!url) return null;
  if (isMaps(url)) return onMaps(url);
  if (url.pathname === "/search") return onSearch(doc);
  return null;
}

function googleUrl(raw) {
  try {
    const url = new URL(String(raw));
    return url.protocol === "https:" && HOST.test(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

function isMaps(url) {
  return url.hostname.startsWith("maps.") || url.pathname === "/maps" || url.pathname.startsWith("/maps/");
}

function onMaps(url) {
  const segment = url.pathname.match(/\/place\/([^/]+)/)?.[1];
  if (!segment) return null;
  const data = decode(url.pathname + url.search);
  const cid = cidOfFeature(data.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1]) ?? cidOf(url.searchParams.get("cid"));
  const placeId = data.match(/!1s(ChI[A-Za-z0-9_-]+)/)?.[1];
  const place = cid ? `cid:${cid}` : placeId && PLACE_ID.test(placeId) ? placeId : null;
  if (!place) return null;
  const name = segment.startsWith("data=") || segment.startsWith("@") ? "" : decode(segment.replaceAll("+", " ")).trim();
  return { where: "maps", place, name };
}

function onSearch(doc) {
  const panel = doc.querySelector("#rhs");
  const title = panel?.querySelector('[data-attrid="title"]');
  if (!panel || !title) return null;
  const cid = onlyCid(panel, "[data-fid]", (element) => cidOfFeature(element.getAttribute("data-fid"))) ?? onlyCid(panel, 'a[href*="ludocid="]', cidOfLink);
  return cid ? { where: "search", place: `cid:${cid}`, name: (title.textContent ?? "").trim() } : null;
}

function onlyCid(panel, selector, read) {
  const found = new Set([...panel.querySelectorAll(selector)].map(read).filter(Boolean));
  return found.size === 1 ? [...found][0] : null;
}

function cidOfLink(link) {
  try {
    return cidOf(new URL(link.getAttribute("href") ?? "", "https://www.google.com").searchParams.get("ludocid"));
  } catch {
    return null;
  }
}

function cidOfFeature(feature) {
  const hex = feature?.match(/^0x[0-9a-f]+:0x([0-9a-f]{1,16})$/i)?.[1];
  return hex ? cidOf(BigInt(`0x${hex}`).toString(10)) : null;
}

function cidOf(value) {
  return value && CID.test(value) ? value : null;
}

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
