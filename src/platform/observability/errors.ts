import { randomUUID } from "node:crypto";

export type ErrorContext = {
  metodo: string;
  rota: string;
  tipo: string;
  tags?: Record<string, string>;
};

export type Dsn = { url: string; chave: string };

export function readDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+|\/+$/g, "");
    if (!u.username || !project) return null;
    return { url: `${u.protocol}//${u.host}/api/${project}/envelope/`, chave: u.username };
  } catch {
    return null;
  }
}

const MASKS: ReadonlyArray<[RegExp, string]> = [
  [/\b(key|token|secret|password|access_token|refresh_token|code|signature)=[^&\s"']+/gi, "$1=[redacted]"],
  [/\bBearer\s+[^\s"']+/gi, "Bearer [redacted]"],
  [/\bya29\.[\w.\-]+/g, "[google-token]"],
  [/\boms(?:at|rt)?_[\w\-]+/g, "[openmapseo-token]"],
  [/\bAIza[\w\-]{10,}/g, "[api-key]"],
  [/\bsk_(live|test)_[\w]+/g, "[stripe-key]"],
  [/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, "[email]"],
];

function maskSecrets(text: string): string {
  return MASKS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

function describe(error: unknown) {
  if (error instanceof Error) {
    const digest = "digest" in error ? String((error as { digest: unknown }).digest) : undefined;
    return { tipo: error.name, mensagem: maskSecrets(error.message), pilha: error.stack === undefined ? undefined : maskSecrets(error.stack), digest };
  }
  return { tipo: "Error", mensagem: maskSecrets(String(error)), pilha: undefined, digest: undefined };
}

export function logLine(error: unknown, ctx: ErrorContext, now = new Date()) {
  const d = describe(error);
  return JSON.stringify({
    nivel: "erro",
    em: now.toISOString(),
    metodo: ctx.metodo,
    rota: ctx.rota,
    origem: ctx.tipo,
    ...(ctx.tags ? { tags: ctx.tags } : {}),
    tipo: d.tipo,
    mensagem: d.mensagem,
    digest: d.digest,
    pilha: d.pilha,
  });
}

export function envelopeSentry(error: unknown, ctx: ErrorContext, dsn: string, now = new Date(), id = randomUUID().replace(/-/g, "")) {
  const d = describe(error);
  const event = {
    event_id: id,
    timestamp: now.getTime() / 1000,
    platform: "node",
    level: "error",
    environment: process.env.NODE_ENV ?? "production",
    transaction: `${ctx.metodo} ${ctx.rota}`,
    tags: { origem: ctx.tipo, ...ctx.tags, ...(d.digest ? { digest: d.digest } : {}) },
    exception: { values: [{ type: d.tipo, value: d.mensagem }] },
    extra: { pilha: d.pilha },
  };
  return [
    JSON.stringify({ event_id: id, sent_at: now.toISOString(), dsn }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");
}

export async function logError(error: unknown, ctx: ErrorContext, delivery: typeof fetch = fetch) {
  console.error(logLine(error, ctx));
  const raw = process.env.SENTRY_DSN;
  const dsn = readDsn(raw);
  if (!dsn || !raw) return;
  try {
    await delivery(dsn.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.chave}, sentry_client=openmapseo/1.0`,
      },
      body: envelopeSentry(error, ctx, raw),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
  }
}