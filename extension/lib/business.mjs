const HOST = /^(?:www\.|maps\.)?google\.(?:com|com\.br|com\.py|com\.ar|pt|es|com\.mx)$/;
const PLACE_ID = /^[A-Za-z0-9_-]{8,200}$/;
const CID = /^[1-9]\d{7,19}$/;
const PROFILE_SIGNS = 'button[jsaction*="category"], [data-item-id="merchant"], [data-item-id="authority"], [data-item-id="oh"], [data-item-id^="phone:"]';
const BELOW_HEADER = '[role="tablist"], [role="region"], [data-item-id]';

export const HOST_ID = "openmapseo-panel";

export function readBusiness(doc) {
  const url = googleUrl(doc.location?.href);
  if (!url) return null;
  if (isMaps(url)) return onMaps(doc, url);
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

function onMaps(doc, url) {
  const segment = url.pathname.match(/\/place\/([^/]+)/)?.[1];
  if (!segment) return null;
  const data = decode(url.pathname + url.search);
  const cid = cidOfFeature(data.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1]) ?? cidOf(url.searchParams.get("cid"));
  const placeId = data.match(/!1s(ChI[A-Za-z0-9_-]+)/)?.[1];
  const place = cid ? `cid:${cid}` : placeId && PLACE_ID.test(placeId) ? placeId : null;
  if (!place) return null;
  const addressName = segment.startsWith("data=") || segment.startsWith("@") ? "" : decode(segment.replaceAll("+", " "));
  const profiles = openProfiles(doc);
  const profile = profiles.find(({ name }) => sameName(name, addressName)) ?? profiles.at(-1);
  if (!profile) return null;
  return { where: "maps", place, name: profile.name, confirmed: sameName(profile.name, addressName), before: headerOf(profile) };
}

function openProfiles(doc) {
  return [...doc.querySelectorAll('[role="main"]')].flatMap((main) => {
    const heading = [...main.querySelectorAll("h1")].find((title) => title.textContent.trim());
    return heading && main.querySelector(PROFILE_SIGNS) ? [{ main, heading, name: heading.textContent.trim() }] : [];
  });
}

function headerOf({ main, heading }) {
  let block = heading;
  while (block !== main && !block.parentElement.querySelector(BELOW_HEADER)) block = block.parentElement;
  return block === main ? heading : block;
}

function sameName(a, b) {
  return comparable(a) !== "" && comparable(a) === comparable(b);
}

function comparable(name) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function onSearch(doc) {
  const panel = doc.querySelector("#rhs");
  const title = panel?.querySelector('[data-attrid="title"]');
  if (!panel || !title) return null;
  const cid = onlyCid(panel, "[data-fid]", (element) => cidOfFeature(element.getAttribute("data-fid"))) ?? onlyCid(panel, 'a[href*="ludocid="]', cidOfLink);
  const before = [...panel.children].find((child) => child.id !== HOST_ID);
  return cid ? { where: "search", place: `cid:${cid}`, name: (title.textContent ?? "").trim(), confirmed: true, before } : null;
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
