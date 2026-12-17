import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "../src/generated/prisma/client";
import { prismaCreditStore } from "../src/features/billing/stripe/store";
import { creditCheckout } from "../src/features/billing/stripe/credit";

const dir = mkdtempSync(path.join(tmpdir(), "openmapseo-stripe-"));
const url = `file:${path.join(dir, "proof.db")}`;
execSync("node scripts/db.mjs", {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});
const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
const store = prismaCreditStore(db);
const account = await db.account.create({ data: { name: "Sample Pet Shop" } });

const event = {
  id: "evt_proof",
  object: "event",
  type: "checkout.session.completed",
  data: {
    object: {
      id: "cs_proof",
      object: "checkout.session",
      mode: "payment",
      payment_status: "paid",
      amount_total: 700,
      client_reference_id: account.id,
      metadata: { accountId: account.id },
      line_items: {
        data: [
          {
            price: {
              id: "price_resolved",
              lookup_key: "opengbp_credits_350",
              metadata: { app: "opengbp", pack: "credits_350", credits: "350" },
              product: { metadata: { app: "opengbp", pack: "credits_350", credits: "350" } },
            },
          },
        ],
      },
    },
  },
};

const first = await creditCheckout(store, event);
const second = await creditCheckout(store, event);
const balance = await db.creditBalance.findUniqueOrThrow({ where: { accountId: account.id } });
const movements = await db.creditMovement.count({ where: { accountId: account.id, reference: "stripe:evt_proof" } });

if (first.tipo !== "creditado" || first.creditos !== 350 || first.saldo !== 350) {
  console.error("first", first);
  process.exit(1);
}
if (second.tipo !== "ja_creditado" || balance.balance !== 350 || movements !== 1) {
  console.error("second", second, balance.balance, movements);
  process.exit(1);
}

console.log(JSON.stringify({ balance: balance.balance, credits: first.creditos, second: second.tipo, movements }));
await db.$disconnect();
