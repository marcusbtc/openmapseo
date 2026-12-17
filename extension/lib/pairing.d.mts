export type PairingStore = {
  read: () => Promise<string | null>;
  write: (value: unknown) => Promise<void>;
};

export type Verdict = { ok: true; token: string } | { ok: false; code: string };

export function verifyToken(raw: string, publicKeyBytes: Uint8Array, now?: () => number): Promise<Verdict>;

export function memoryStore(initial?: string | null): PairingStore;

export function chromeStore(area: {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}): PairingStore;

export function savePairing(
  store: PairingStore,
  raw: string,
  publicKeyBytes: Uint8Array,
  now?: () => number,
): Promise<{ ok: true; state: "paired" } | { ok: false; code: string }>;

export function readPairing(
  store: PairingStore,
  publicKeyBytes: Uint8Array,
  now?: () => number,
): Promise<{ state: "signedOut" | "paired" }>;
