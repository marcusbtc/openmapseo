import "server-only";

import type { ConnectableNetwork } from "@/features/connections/catalog";
import { ConnectionError } from "@/features/connections/types";

const recentRequests = new Map<string, number[]>();
const blockedUntil = new Map<string, number>();

function waitText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes >= 60 ? `${Math.ceil(minutes / 60)} h` : `${minutes} min`;
}

function assertNotBlocked(network: ConnectableNetwork, key: string): void {
  const until = blockedUntil.get(key);
  if (until && until > Date.now()) {
    throw new ConnectionError(network, "rateLimited", "limiteTempo", { time: waitText(until - Date.now()) });
  }
  if (until) blockedUntil.delete(key);
}

export function reserveRequest(network: ConnectableNetwork, key: string, maxRequests: number, windowMs: number): void {
  const bucket = `${network}:${key}`;
  assertNotBlocked(network, bucket);
  const now = Date.now();
  const recent = (recentRequests.get(bucket) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= maxRequests) {
    throw new ConnectionError(network, "rateLimited", "leiturasSeguidas", { time: waitText(windowMs - (now - recent[0])) });
  }
  recent.push(now);
  recentRequests.set(bucket, recent);
}

export function blockUntil(network: ConnectableNetwork, key: string, untilMs: number): void {
  blockedUntil.set(`${network}:${key}`, untilMs);
}
