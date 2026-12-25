export const HOSTED_SERVICES = ["data", "text", "image"] as const;
export type HostedService = (typeof HOSTED_SERVICES)[number];

export type HostedAccount = { name: string; email: string | null; active: boolean; buyUrl: string };
export type HostedRate = { credits: number; units: number };
export type HostedDiscount = { percent: number; until: string };
export type HostedProblem = { kind: "price" | "limit" | "down" | "kept"; at: number; credits?: number };

export type HostedReading = {
  account: HostedAccount | null;
  balance: number;
  rates: Readonly<Record<string, HostedRate>>;
  discount: HostedDiscount | null;
  readAt: number;
  problem: HostedProblem | null;
};

export type HostedState = HostedReading & { link: "off" | "on" | "ended"; services: readonly HostedService[] };

export const NO_READING: HostedReading = { account: null, balance: 0, rates: {}, discount: null, readAt: 0, problem: null };
export const NOT_CONNECTED: HostedState = { ...NO_READING, link: "off", services: [] };

const HELD = Symbol.for("openmapseo.hosted-state");
const shared = globalThis as { [HELD]?: HostedState };

export function hostedState(): HostedState {
  return shared[HELD] ?? NOT_CONNECTED;
}

export function holdHostedState(state: HostedState): void {
  shared[HELD] = state;
}

export function isHostedService(value: unknown): value is HostedService {
  return (HOSTED_SERVICES as readonly unknown[]).includes(value);
}

export function usesHosted(service: HostedService): boolean {
  const { link, services } = hostedState();
  return link !== "off" && services.includes(service);
}
