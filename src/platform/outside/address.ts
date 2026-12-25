import { BlockList, isIP } from "node:net";

export type Resolved = { address: string; family: number };
export type Lookup = (host: string) => Promise<Resolved[]>;
export type OutsideUrl = { ok: true; url: URL } | { ok: false; code: "url" | "private" };
export type AddressCheck = { ok: true; address: string; family: number } | { ok: false; code: "private" | "dns" };
export type PublicAddresses = { ok: true; addresses: Resolved[] } | { ok: false; code: "private" | "dns" };

type Range = [network: string, bits: number];

const MAX_URL_LENGTH = 2_000;

const RESERVED_V4: Range[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const MAPPED_V4 = "::ffff:";
const NAT64 = "64:ff9b::";

const GLOBAL_V6: Range[] = [
  ["2000::", 3],
  [`${MAPPED_V4}0.0.0.0`, 96],
  [`${NAT64}0.0.0.0`, 96],
];

const RESERVED_V6: Range[] = [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["3fff::", 20],
];

function sixToFour(ip: string): string {
  const [a, b, c, d] = ip.split(".").map(Number);
  return `2002:${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}::`;
}

function insideV6([network, bits]: Range): Range[] {
  return [
    [`${MAPPED_V4}${network}`, 96 + bits],
    [`${NAT64}${network}`, 96 + bits],
    [sixToFour(network), 16 + bits],
  ];
}

function listOf(ranges: Range[], type: "ipv4" | "ipv6"): BlockList {
  const list = new BlockList();
  for (const [network, bits] of ranges) list.addSubnet(network, bits, type);
  return list;
}

const reservedV4 = listOf(RESERVED_V4, "ipv4");
const globalV6 = listOf(GLOBAL_V6, "ipv6");
const reservedV6 = listOf([...RESERVED_V6, ...RESERVED_V4.flatMap(insideV6)], "ipv6");

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return reservedV4.check(ip, "ipv4");
  if (version === 6) return !globalV6.check(ip, "ipv6") || reservedV6.check(ip, "ipv6");
  return true;
}

function withoutBrackets(host: string): string {
  return host.replace(/^\[|\]$/g, "");
}

function privateName(host: string): boolean {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  return labels.length === 1 || ["localhost", "local", "internal"].includes(labels[labels.length - 1]);
}

export function checkOutsideUrl(raw: string, options: { anyPort?: boolean } = {}): OutsideUrl {
  if (raw.length > MAX_URL_LENGTH) return { ok: false, code: "url" };
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, code: "url" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, code: "url" };
  if (url.username || url.password) return { ok: false, code: "url" };
  if (url.port && url.port !== "443" && url.port !== "80" && !options.anyPort) return { ok: false, code: "url" };
  const host = withoutBrackets(url.hostname);
  if (isIP(host) ? isBlockedIp(host) : privateName(host)) return { ok: false, code: "private" };
  return { ok: true, url };
}

export async function resolvePublic(host: string, lookup: Lookup): Promise<PublicAddresses> {
  let addresses: Resolved[];
  try {
    addresses = await lookup(host);
  } catch {
    return { ok: false, code: "dns" };
  }
  if (!addresses.length) return { ok: false, code: "dns" };
  if (addresses.some(({ address }) => isBlockedIp(address))) return { ok: false, code: "private" };
  return { ok: true, addresses };
}

export async function checkAddress(host: string, lookup: Lookup): Promise<AddressCheck> {
  const bare = withoutBrackets(host);
  const literal = isIP(bare);
  if (literal) return isBlockedIp(bare) ? { ok: false, code: "private" } : { ok: true, address: bare, family: literal };
  const answers = await resolvePublic(bare, lookup);
  if (!answers.ok) return answers;
  const [{ address, family }] = answers.addresses;
  return { ok: true, address, family };
}
