import type { GridMetrics } from "@/features/grid/metrics";
import { forEachLimited } from "@/platform/cron/pool";

const KINDS = ["grade", "saude"] as const;
export type TrackingKind = (typeof KINDS)[number];

const FREQUENCIES = ["semanal", "mensal"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export type FrequencyChoice = Frequency | "desligado";

const PER_RUN_LIMIT = 20;

export const RETRY_WAIT_MS = 24 * 60 * 60_000;

const DAY_MS = 24 * 60 * 60_000;

export function isKind(v: unknown): v is TrackingKind {
  return typeof v === "string" && (KINDS as readonly string[]).includes(v);
}

export function isFrequency(v: unknown): v is Frequency {
  return typeof v === "string" && (FREQUENCIES as readonly string[]).includes(v);
}

export function readChoice(v: unknown): FrequencyChoice | null {
  if (v === "desligado") return v;
  return isFrequency(v) ? v : null;
}

export function addPeriod(de: Date, frequency: Frequency): Date {
  if (frequency === "semanal") return new Date(de.getTime() + 7 * DAY_MS);
  const year = de.getUTCFullYear();
  const mes = de.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, mes + 1, 0)).getUTCDate();
  const d = Math.min(de.getUTCDate(), lastDay);
  return new Date(Date.UTC(year, mes, d, de.getUTCHours(), de.getUTCMinutes(), de.getUTCSeconds(), de.getUTCMilliseconds()));
}

export function nextAfter(marked: Date, frequency: Frequency, now: Date): Date {
  let proxima = addPeriod(marked, frequency);
  for (let i = 0; proxima.getTime() <= now.getTime() && i < 1_000; i += 1) proxima = addPeriod(proxima, frequency);
  return proxima;
}

export function runKey(id: string, marked: Date): string {
  const clean = id.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  return `ag-${clean}-${marked.getTime().toString(36)}`;
}

export function runsPerMonth(frequency: Frequency): number {
  return frequency === "semanal" ? 4 : 1;
}

export type Scheduled = {
  id: string;
  accountId: string;
  perfilId: string;
  tipo: TrackingKind;
  frequencia: Frequency;
  palavra: string;
  tamanho: number;
  proximaEm: Date;
};

export type RunResult = { ok: true } | { ok: false; codigo: string; retry: boolean };

export type DepsAgenda = {
  agora: () => Date;
  overdue: (now: Date, limit: number) => Promise<Scheduled[]>;
  reservar: (id: string, de: Date, para: Date) => Promise<boolean>;
  run: (item: Scheduled, key: string) => Promise<RunResult>;
  registrar: (id: string, entry: { em: Date; status: string; proximaEm?: Date }) => Promise<void>;
};

export type RunSummary = { overdue: number; ran: number; ok: number; failures: Array<{ id: string; codigo: string }> };

export async function runDue(deps: DepsAgenda, limit = PER_RUN_LIMIT, concurrency = 1): Promise<RunSummary> {
  const now = deps.agora();
  const list = await deps.overdue(now, limit);
  const summary: RunSummary = { overdue: list.length, ran: 0, ok: 0, failures: [] };
  await forEachLimited(list, concurrency, async (item) => {
    const proxima = nextAfter(item.proximaEm, item.frequencia, now);
    if (!(await deps.reservar(item.id, item.proximaEm, proxima))) return;
    summary.ran += 1;
    let result: RunResult;
    try {
      result = await deps.run(item, runKey(item.id, item.proximaEm));
    } catch {
      result = { ok: false, codigo: "erro", retry: true };
    }
    if (result.ok) {
      summary.ok += 1;
      await deps.registrar(item.id, { em: now, status: "ok" });
      return;
    }
    summary.failures.push({ id: item.id, codigo: result.codigo });
    const attempt = new Date(now.getTime() + RETRY_WAIT_MS);
    const before = result.retry && attempt.getTime() < proxima.getTime();
    await deps.registrar(item.id, { em: now, status: result.codigo, ...(before ? { proximaEm: attempt } : {}) });
  });
  return summary;
}

export type GridHistoryPoint = {
  metrics?: GridMetrics;
  readAt: Date;
  source: string;
  size: number;
  average: number;
  nearAverage: number;
  inTop3: number;
  inTop20: number;
  total: number;
  shape?: string;
};

export type GridChange = {
  nearbyAverage: number;
  noTopo3: number;
};

export function gridChange(points: readonly GridHistoryPoint[]): GridChange | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const first = points.find((p) => p.size === last.size && p.shape === last.shape);
  if (!first || first === last) return null;
  return { nearbyAverage: first.nearAverage - last.nearAverage, noTopo3: last.inTop3 - first.inTop3 };
}
