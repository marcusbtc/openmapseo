#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { databaseUrl } from "../src/platform/db/database-url.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.chdir(root);

const MAX = 100000;

function flagValue(argv, name) {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--")) return argv[i + 1].trim();
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  return joined ? joined.slice(name.length + 3).trim() : "";
}

export function parseAdjustArgs(argv) {
  const email = flagValue(argv, "email").toLowerCase();
  const credits = Number(flagValue(argv, "credits"));
  const reason = flagValue(argv, "reason");
  if (!email.includes("@")) throw new Error("Pass --email with an email address.");
  if (!Number.isInteger(credits) || credits < 1 || credits > MAX) throw new Error(`--credits must be between 1 and ${MAX}.`);
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(reason)) throw new Error("--reason must be short, with no spaces (for example engines-test).");
  return { email, credits, reason };
}

const nowIso = () => new Date().toISOString().replace("Z", "+00:00");

export async function adjustCredits({ email, credits, reason, url }) {
  const reference = `ajuste:${reason}`;
  if (url.startsWith("file:")) {
    const { default: Database } = await import("better-sqlite3");
    const db = new Database(url.replace(/^file:/, ""));
    try {
      return db.transaction(() => {
        const u = db.prepare('SELECT account_id FROM "usuarios" WHERE email = ?').get(email);
        if (!u) throw new Error(`No user with ${email}.`);
        const account = u.account_id;
        const current = db.prepare('SELECT saldo FROM "saldos_credito" WHERE account_id = ?').get(account)?.saldo ?? 0;
        if (db.prepare('SELECT 1 FROM "movimentos_credito" WHERE account_id = ? AND referencia = ?').get(account, reference)) {
          return { credited: 0, balance: current };
        }
        const after = current + credits;
        db.prepare(
          'INSERT INTO "saldos_credito" (account_id, saldo, atualizado_em) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET saldo = excluded.saldo, atualizado_em = excluded.atualizado_em',
        ).run(account, after, nowIso());
        db.prepare(
          'INSERT INTO "movimentos_credito" (id, account_id, tipo, creditos, item, referencia, saldo_depois, criado_em) VALUES (?, ?, \'ajuste\', ?, ?, ?, ?, ?)',
        ).run(`aj${randomBytes(11).toString("hex")}`, account, credits, `ajuste:${reason}`, reference, after, nowIso());
        return { credited: credits, balance: after };
      })();
    } finally {
      db.close();
    }
  }
  const { default: pg } = await import("pg");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("BEGIN");
    const u = await c.query('SELECT account_id FROM "usuarios" WHERE email = $1', [email]);
    if (!u.rowCount) throw new Error(`No user with ${email}.`);
    const account = u.rows[0].account_id;
    const s = await c.query(
      'INSERT INTO "saldos_credito" (account_id, saldo, atualizado_em) VALUES ($1, 0, now()) ON CONFLICT (account_id) DO UPDATE SET saldo = "saldos_credito".saldo RETURNING saldo',
      [account],
    );
    const current = s.rows[0]?.saldo ?? 0;
    const existing = await c.query('SELECT 1 FROM "movimentos_credito" WHERE account_id = $1 AND referencia = $2', [account, reference]);
    if (existing.rowCount) {
      await c.query("ROLLBACK");
      return { credited: 0, balance: current };
    }
    const after = current + credits;
    await c.query(
      'INSERT INTO "saldos_credito" (account_id, saldo, atualizado_em) VALUES ($1, $2, now()) ON CONFLICT (account_id) DO UPDATE SET saldo = excluded.saldo, atualizado_em = now()',
      [account, after],
    );
    await c.query(
      'INSERT INTO "movimentos_credito" (id, account_id, tipo, creditos, item, referencia, saldo_depois) VALUES ($1, $2, \'ajuste\', $3, $4, $5, $6)',
      [`aj${randomBytes(11).toString("hex")}`, account, credits, `ajuste:${reason}`, reference, after],
    );
    await c.query("COMMIT");
    return { credited: credits, balance: after };
  } catch (error) {
    await c.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await c.end();
  }
}

async function main() {
  try { process.loadEnvFile(); } catch {}
  const { email, credits, reason } = parseAdjustArgs(process.argv.slice(2));
  const r = await adjustCredits({ email, credits, reason, url: databaseUrl() });
  console.log(r.credited ? `Credited ${r.credited} to ${email} (ajuste:${reason}). Balance: ${r.balance}.` : `ajuste:${reason} was already applied for ${email}. Balance: ${r.balance}.`);
}

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (runDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
