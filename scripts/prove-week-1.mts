import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "../src/generated/prisma/client";
import { callDataForSeo, pedidoBusinessInfo } from "../src/platform/dataforseo/client";
import { identityFromDataForSeo, manualIdentity } from "../src/features/gbp/identity";
import { decideTopUp } from "../src/features/gbp/ledger";
import { quote } from "../src/features/gbp/prices";

const dir = mkdtempSync(path.join(tmpdir(), "openmapseo-week1-"));
const url = `file:${path.join(dir, "proof.db")}`;
execSync("node scripts/db.mjs", {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});
const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

const providerBody = {
  cost: 0.0054,
  status_code: 20000,
  tasks: [
    {
      id: "proof-task",
      result: [
        {
          items: [
            {
              title: "Sample Pet Shop",
              address: "10 Flower Street",
              category: "Pet shop",
              place_id: "ChIJproof",
              cid: "4242",
              is_claimed: false,
              rating: { value: 4.2, votes_count: 3 },
            },
          ],
        },
      ],
    },
  ],
};

const response = await callDataForSeo(pedidoBusinessInfo("Sample Pet Shop", "Foz do Iguaçu"), {
  login: "login",
  senha: "do-not-store",
  fetch: (async () => new Response(JSON.stringify(providerBody), { status: 200 })) as typeof fetch,
});

if (response.registro.costMicroUsd !== 5400) {
  console.error("cost", response.registro.costMicroUsd);
  process.exit(1);
}
if (JSON.stringify(response.registro).includes("do-not-store")) {
  console.error("the password leaked into the call record");
  process.exit(1);
}

const card = identityFromDataForSeo(
  response.body,
  manualIdentity({ nome: "draft", cidade: "Foz do Iguaçu", linkMaps: null, mapsHint: null }),
);

const account = await db.account.create({ data: { name: "Sample Pet Shop" } });
await db.providerCall.create({
  data: {
    accountId: account.id,
    provider: "dataforseo",
    endpoint: response.registro.endpoint,
    costMicroUsd: response.registro.costMicroUsd,
    credits: quote("conectar"),
    httpStatus: response.registro.statusHttp,
    taskId: response.registro.taskId,
  },
});
await db.googleProfile.create({
  data: {
    accountId: account.id,
    name: card.nome,
    city: card.cidade,
    placeId: card.placeId,
    cid: card.cid,
    category: card.categoria,
    source: card.origem,
    favorite: true,
    costMicroUsd: response.registro.costMicroUsd,
    claimed: card.reivindicado,
    ratingHundredths: card.notaCentesimos,
    reviewCount: card.totalAvaliacoes,
  },
});

const topUp = await db.creditTopUp.create({
  data: { accountId: account.id, packId: "opengbp_credits_350", credits: 350, usdCents: 700, status: "pendente" },
});
await db.creditBalance.create({ data: { accountId: account.id, balance: 0 } });

async function confirm() {
  const current = await db.creditTopUp.findUniqueOrThrow({ where: { id: topUp.id } });
  const balance = await db.creditBalance.findUniqueOrThrow({ where: { accountId: account.id } });
  const decision = decideTopUp({
    exists: true,
    confirmed: current.status === "confirmada",
    balance: balance.balance,
    credits: current.credits,
  });
  if (decision.kind === "confirmar") {
    await db.creditBalance.update({ where: { accountId: account.id }, data: { balance: decision.balanceAfter } });
    await db.creditTopUp.update({ where: { id: topUp.id }, data: { status: "confirmada" } });
  }
  return decision;
}

const first = await confirm();
const second = await confirm();
const finalBalance = await db.creditBalance.findUniqueOrThrow({ where: { accountId: account.id } });
const call = await db.providerCall.findFirstOrThrow({ where: { accountId: account.id } });
const profile = await db.googleProfile.findFirstOrThrow({ where: { accountId: account.id } });

if (first.kind !== "confirmar" || first.balanceAfter !== 350) {
  console.error("first top-up", first);
  process.exit(1);
}
if (second.kind !== "ja_confirmada" || finalBalance.balance !== 350) {
  console.error("second top-up", second, finalBalance.balance);
  process.exit(1);
}
if (call.costMicroUsd !== 5400 || call.credits !== 0) {
  console.error("call", call);
  process.exit(1);
}
if (profile.name !== "Sample Pet Shop" || profile.placeId !== "ChIJproof") {
  console.error("profile", profile);
  process.exit(1);
}

console.log(
  JSON.stringify({
    profile: profile.name,
    placeId: profile.placeId,
    costMicroUsd: call.costMicroUsd,
    connectCredits: call.credits,
    balance: finalBalance.balance,
    second: second.kind,
  }),
);
await db.$disconnect();
