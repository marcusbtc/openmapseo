import { isIP } from "node:net";

function v4(ip: string): number | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const s of p) {
    if (!/^\d{1,3}$/.test(s)) return null;
    const x = Number(s);
    if (x > 255) return null;
    n = n * 256 + x;
  }
  return n;
}

const BANDS_V4: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function v4Blocked(n: number): boolean {
  return BANDS_V4.some(([base, bits]) => {
    const b = v4(base)!;
    const mascara = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return ((n & mascara) >>> 0) === ((b & mascara) >>> 0);
  });
}

export function blockedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "").toLowerCase();
  const kind = isIP(clean);
  if (kind === 4) return v4Blocked(v4(clean)!);
  if (kind !== 6) return true;
  if (clean === "::" || clean === "::1") return true;
  const embedded = clean.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (embedded) return v4Blocked(v4(embedded[1]) ?? 0);
  const hex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) return v4Blocked(((parseInt(hex[1], 16) << 16) >>> 0) + parseInt(hex[2], 16));
  const first = parseInt(clean.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  if (clean.startsWith("2001:db8:")) return true;
  return false;
}

export function allowedUrl(raw: string | null | undefined): URL | null {
  const t = raw?.trim();
  if (!t) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (isIP(host.replace(/^\[|\]$/g, ""))) {
    if (blockedIp(host)) return null;
  } else if (!host.includes(".")) {
    return null;
  }
  u.hash = "";
  return u;
}
