import { isIP } from "node:net";

import type { WebhookKind } from "./events";

export type UrlProblem = "url" | "https" | "private" | "slack" | "discord" | "dns";
export type UrlCheck = { ok: true; url: URL } | { ok: false; code: UrlProblem };
export type Resolved = { address: string; family: number };
export type Lookup = (host: string) => Promise<Resolved[]>;
export type AddressCheck = { ok: true; address: string; family: number } | { ok: false; code: "private" | "dns" };

const BLOCKED_V4: Array<[string, number]> = [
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

function v4Number(ip: string): number {
  return ip.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
}

function blockedV4(ip: string): boolean {
  const value = v4Number(ip);
  return BLOCKED_V4.some(([network, bits]) => {
    const size = 2 ** (32 - bits);
    const start = v4Number(network);
    return value >= start && value < start + size;
  });
}

function v6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted) {
    const value = v4Number(dotted[1]);
    text = text.slice(0, -dotted[1].length) + `${(value >>> 16).toString(16)}:${(value & 0xffff).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (text.includes("::") ? missing < 0 : left.length !== 8) return null;
  const groups = [...left, ...Array(text.includes("::") ? missing : 0).fill("0"), ...right].map((group) => parseInt(group || "0", 16));
  return groups.length === 8 && groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff) ? groups : null;
}

function blockedV6(ip: string): boolean {
  const groups = v6Groups(ip);
  if (!groups) return true;
  const [first] = groups;
  if (groups.every((group) => group === 0)) return true;
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return true;
  const embedded = `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) return blockedV4(embedded);
  if (first === 0x64 && groups[1] === 0xff9b) return blockedV4(embedded);
  if (first === 0x2002) return blockedV4(`${groups[1] >> 8}.${groups[1] & 255}.${groups[2] >> 8}.${groups[2] & 255}`);
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  if (first === 0x2001 && groups[1] === 0x0db8) return true;
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return blockedV4(ip);
  if (version === 6) return blockedV6(ip);
  return true;
}

const SLACK = /^https:\/\/hooks\.slack\.com\/services\/[\w/-]+$/;
const DISCORD = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function checkUrl(raw: string, options: { production: boolean; kind?: WebhookKind }): UrlCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, code: "url" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, code: "url" };
  if (url.username || url.password || raw.length > 2000) return { ok: false, code: "url" };
  if (url.port && url.port !== "443" && url.port !== "80" && options.production) return { ok: false, code: "url" };
  if (url.protocol !== "https:" && options.production) return { ok: false, code: "https" };
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return { ok: false, code: "private" };
  if (isIP(host) && isBlockedIp(host)) return { ok: false, code: "private" };
  if (options.kind === "slack" && !SLACK.test(url.href)) return { ok: false, code: "slack" };
  if (options.kind === "discord" && !DISCORD.test(url.href)) return { ok: false, code: "discord" };
  return { ok: true, url };
}

export async function checkAddress(host: string, lookup: Lookup): Promise<AddressCheck> {
  const bare = host.replace(/^\[|\]$/g, "");
  if (isIP(bare)) return isBlockedIp(bare) ? { ok: false, code: "private" } : { ok: true, address: bare, family: isIP(bare) };
  let answers: Resolved[];
  try {
    answers = await lookup(bare);
  } catch {
    return { ok: false, code: "dns" };
  }
  if (!answers.length) return { ok: false, code: "dns" };
  if (answers.some((answer) => isBlockedIp(answer.address))) return { ok: false, code: "private" };
  return { ok: true, address: answers[0].address, family: answers[0].family };
}
