export const LOCALE_PREFIXES = { "/pt": "pt-BR", "/es": "es" };
export const PUBLIC_ROOTS = ["features", "pricing", "docs", "blog", "demo", "privacy", "terms", "tools", "google-business-profile"];

export function splitLocale(path) {
  for (const [prefix, locale] of Object.entries(LOCALE_PREFIXES)) {
    if (path === prefix) return { locale, route: "/" };
    if (path.startsWith(`${prefix}/`)) return { locale, route: path.slice(prefix.length) };
  }
  return { locale: "en", route: path };
}

export function isPublic(path) {
  const { route } = splitLocale(path);
  return route === "/" || PUBLIC_ROOTS.includes(route.split("/")[1]);
}

export function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function decodeEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
    const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return String.fromCodePoint(point);
  });
}

function textOf(fragment) {
  return decodeEntities(fragment.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function attributesOf(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

export function readTags(html) {
  const headEnd = html.indexOf("</head>");
  const head = headEnd === -1 ? html : html.slice(0, headEnd);
  const tags = [...html.matchAll(/<(meta|link)\b[^>]*>/gi)].map((match) => ({ element: match[1].toLowerCase(), attributes: attributesOf(match[0]) }));
  const meta = (key, value) => tags.find((tag) => tag.element === "meta" && tag.attributes[key]?.toLowerCase() === value)?.attributes.content ?? null;
  const links = (rel) => tags.filter((tag) => tag.element === "link" && tag.attributes.rel?.toLowerCase().split(/\s+/).includes(rel)).map((tag) => tag.attributes);
  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const hreflang = {};
  for (const link of links("alternate")) if (link.hreflang) hreflang[link.hreflang] = link.href;
  return {
    title: title ? textOf(title[1]) : null,
    description: meta("name", "description"),
    canonical: links("canonical")[0]?.href ?? null,
    hreflang,
    ogTitle: meta("property", "og:title"),
    ogImage: meta("property", "og:image"),
    robots: meta("name", "robots"),
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => textOf(match[1])),
  };
}

export function linksOf(html, pageUrl, internalOrigins) {
  const paths = new Set();
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attributesOf(match[0]).href;
    if (!href || /^(mailto|tel|javascript):/i.test(href)) continue;
    const url = new URL(href, pageUrl);
    if (internalOrigins.has(url.origin)) paths.add(normalizePath(url.pathname));
  }
  return paths;
}

function flightRows(html) {
  let flight = "";
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(match[1]);
  const bytes = Buffer.from(flight, "utf8");
  const rows = new Map();
  let position = 0;
  while (position < bytes.length) {
    const colon = bytes.indexOf(0x3a, position);
    if (colon === -1) break;
    const id = bytes.subarray(position, colon).toString();
    if (bytes[colon + 1] === 0x54) {
      const comma = bytes.indexOf(0x2c, colon);
      const length = parseInt(bytes.subarray(colon + 2, comma).toString(), 16);
      rows.set(id, { text: true, body: bytes.subarray(comma + 1, comma + 1 + length).toString(), head: bytes.subarray(position, comma + 1).toString() });
      position = comma + 1 + length;
    } else {
      const end = bytes.indexOf(0x0a, colon) === -1 ? bytes.length : bytes.indexOf(0x0a, colon);
      rows.set(id, { text: false, body: bytes.subarray(colon + 1, end).toString() });
      position = end + 1;
    }
  }
  return rows;
}

function parseRow(body) {
  for (const candidate of [body, body.replace(/^[A-Z]+/, "")]) {
    try {
      return JSON.parse(candidate);
    } catch {}
  }
  return undefined;
}

function findMessages(value, found = []) {
  if (!value || typeof value !== "object") return found;
  if (!Array.isArray(value) && value.messages && typeof value.messages === "object" && !Array.isArray(value.messages)) {
    found.push(value.messages);
    return found;
  }
  for (const child of Object.values(value)) findMessages(child, found);
  return found;
}

function textReferences(value, ids = new Set()) {
  if (typeof value === "string" && /^\$[0-9a-f]+$/.test(value)) ids.add(value.slice(1));
  else if (value && typeof value === "object") for (const child of Object.values(value)) textReferences(child, ids);
  return ids;
}

function documentBytes(text) {
  const escaped = JSON.stringify(text).replace(/[&<>\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return Buffer.byteLength(escaped) - 2;
}

export function messagesPayload(html) {
  const rows = flightRows(html);
  const catalogs = [...rows.values()].filter((row) => !row.text).flatMap((row) => findMessages(parseRow(row.body)));
  if (catalogs.length === 0) return null;
  let bytes = 0;
  for (const catalog of catalogs) {
    bytes += documentBytes(JSON.stringify(catalog));
    for (const id of textReferences(catalog)) {
      const row = rows.get(id);
      if (row?.text) bytes += documentBytes(row.head + row.body);
    }
  }
  return { documentBytes: bytes, catalogs: catalogs.length, topLevelKeys: Object.keys(catalogs[0]).length };
}
