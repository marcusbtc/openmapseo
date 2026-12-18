export const CAP_DEFAULT = 60;
export const CAP_MAX = 120;

const PLACE_LINK = "a[href*='/maps/place/']";
const RATING_LABEL = /^\s*(\d[.,]\d)\D+?(\d[\d.,\s\u00a0\u202f]*)/;
const RATING_TEXT = /^\d[.,]\d$/;
const COUNT_TEXT = /^\(([\d.,\s\u00a0\u202f]+)\)$/;
const PHONE = /^\+?[\d\s().\-\u00a0]{7,}$/;
const CSV_COLUMNS = ["csv_name", "csv_rating", "csv_reviews", "csv_category", "csv_address", "csv_phone", "csv_website", "csv_maps", "csv_cid", "csv_place"];

export function clampCap(value) {
  const number = Math.trunc(Number(value));
  if (!Number.isFinite(number)) return CAP_DEFAULT;
  return Math.min(CAP_MAX, Math.max(1, number));
}

function clean(value) {
  return String(value ?? "")
    .replace(/[\s\u00a0\u202f]+/g, " ")
    .trim();
}

function digits(value) {
  const only = String(value ?? "").replace(/\D/g, "");
  return only ? Number(only) : 0;
}

function decoded(href) {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

function ratingOf(card) {
  for (const node of Array.from(card.querySelectorAll("[role='img'][aria-label]"))) {
    const found = (node.getAttribute("aria-label") ?? "").match(RATING_LABEL);
    if (found) return { rating: Number(found[1].replace(",", ".")), reviewCount: digits(found[2]), node };
  }
  const leaves = Array.from(card.querySelectorAll("span")).filter((node) => node.children.length === 0);
  const ratingNode = leaves.find((node) => RATING_TEXT.test(clean(node.textContent)));
  if (!ratingNode) return { rating: null, reviewCount: 0, node: null };
  const countNode = leaves.find((node) => COUNT_TEXT.test(clean(node.textContent)));
  return { rating: Number(clean(ratingNode.textContent).replace(",", ".")), reviewCount: countNode ? digits(countNode.textContent) : 0, node: ratingNode };
}

function segments(line) {
  return Array.from(line.children)
    .map((child) => clean(child.textContent).replace(/^·\s*/, "").trim())
    .filter(Boolean);
}

function infoLines(card, ratingNode) {
  const leaves = Array.from(card.querySelectorAll(".W4Efsd")).filter((line) => !line.querySelector(".W4Efsd"));
  const nested = leaves.filter((line) => line.parentElement?.classList.contains("W4Efsd"));
  if (nested.length > 0) return nested;
  return leaves.filter((line) => !(ratingNode && line.contains(ratingNode)));
}

function websiteOf(card, placeHref) {
  for (const anchor of Array.from(card.querySelectorAll("a[href]"))) {
    const href = anchor.getAttribute("href") ?? "";
    if (href === placeHref) continue;
    let url;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (/(^|\.)google\.|(^|\.)gstatic\.|(^|\.)goo\.gl$/.test(url.hostname)) continue;
    return url.href;
  }
  return "";
}

function phoneOf(card, lines) {
  const marked = card.querySelector(".UsdlK");
  if (marked && clean(marked.textContent)) return clean(marked.textContent);
  for (const line of lines.slice(1)) {
    const found = segments(line).find((part) => PHONE.test(part) && digits(part) >= 1_000_000);
    if (found) return found;
  }
  return "";
}

function mapsLinkOf(name, cid, placeId, href) {
  if (placeId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
  if (cid) return `https://www.google.com/maps?cid=${cid}`;
  if (!href) return "";
  try {
    const url = new URL(href, "https://www.google.com");
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

export function parseCard(card) {
  const link = card.querySelector(PLACE_LINK);
  const href = link?.getAttribute("href") ?? "";
  const name = clean(card.getAttribute("aria-label") || link?.getAttribute("aria-label") || card.querySelector(".fontHeadlineSmall")?.textContent);
  if (!name) return null;
  const text = decoded(href);
  const hex = text.match(/!1s0x[0-9a-f]+:0x([0-9a-f]+)/i);
  const cid = hex ? BigInt(`0x${hex[1]}`).toString(10) : null;
  const place = text.match(/!19s(ChI[A-Za-z0-9_-]+)/);
  const placeId = place ? place[1] : null;
  const { rating, reviewCount, node } = ratingOf(card);
  const lines = infoLines(card, node);
  const first = lines[0] ? segments(lines[0]) : [];
  return {
    name,
    rating,
    reviewCount,
    category: first[0] ?? "",
    address: first.length > 1 ? first[first.length - 1] : "",
    phone: phoneOf(card, lines),
    website: websiteOf(card, href),
    mapsLink: mapsLinkOf(name, cid, placeId, href),
    cid,
    placeId,
  };
}

function normalized(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function itemKeys(item) {
  const keys = [];
  if (item.cid) keys.push(`cid:${item.cid}`);
  if (item.placeId) keys.push(`place:${item.placeId}`);
  if (item.address || keys.length === 0) keys.push(`name:${normalized(item.name)}|${normalized(item.address ?? "")}`);
  return keys;
}

export function dedupe(items) {
  const seen = new Set();
  const output = [];
  for (const item of items) {
    const keys = itemKeys(item);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    output.push(item);
  }
  return output;
}

export function parseFeed(doc) {
  const root = doc.querySelector("[role='feed']") ?? doc;
  const items = [];
  for (const card of Array.from(root.querySelectorAll("[role='article']"))) {
    const item = parseCard(card);
    if (item) items.push(item);
  }
  return dedupe(items);
}

export function feedScroller(doc) {
  let node = doc.querySelector("[role='feed']");
  while (node && node !== doc.body) {
    if (node.scrollHeight > node.clientHeight + 4) return node;
    node = node.parentElement;
  }
  return doc.querySelector("[role='feed']");
}

export function listEnded(doc) {
  return Boolean(doc.querySelector("[role='feed'] .HlvSq"));
}

export async function collect({ cap, feed, read, ended, wait, onProgress = (count) => count, stalls = 3, cancelled = () => false }) {
  let items = read();
  let stalled = 0;
  onProgress(Math.min(items.length, cap));
  while (items.length < cap && !ended() && stalled < stalls && !cancelled()) {
    const box = feed();
    if (!box) break;
    box.scrollTop = box.scrollHeight;
    await wait();
    const next = read();
    stalled = next.length > items.length ? 0 : stalled + 1;
    items = next;
    onProgress(Math.min(items.length, cap));
  }
  return items.slice(0, cap);
}

function cell(value) {
  const text = String(value ?? "");
  const phone = /^\+[\d\s().-]+$/.test(text);
  const safe = !phone && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function listCsv(items, texts) {
  const header = CSV_COLUMNS.map((key) => cell(texts[key].message)).join(",");
  const rows = items.map((item) =>
    [item.name, item.rating === null ? "" : item.rating.toFixed(1), String(item.reviewCount), item.category, item.address, item.phone, item.website, item.mapsLink, item.cid ?? "", item.placeId ?? ""].map(cell).join(","),
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}\r\n`;
}

export function csvName(search) {
  const base = String(search ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `maps-${base || "list"}.csv`;
}

export function sendable(items) {
  return items.filter((item) => Object.values(item).every((value) => typeof value !== "string" || !/<[a-z!/]/i.test(value)));
}
