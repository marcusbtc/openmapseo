import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { describe, it } from "node:test";

import { AUSTIN } from "@/features/gbp/paid-features/world";
import { balanceOf, payingAccount, START_BALANCE } from "@/platform/credits/test-ledger";

const { runAccountAiGrid } = await import("@/features/ai-grid/store");
const { quote } = await import("@/features/gbp/prices");
const { verifyAccount } = await import("./store");

type Business = { accountId: string; profileId: string };
type Paid = { price: number; ask: (business: Business) => Promise<{ ok: boolean }> };

const KEY = "one-key-0001";
const CHECK = quote("visaoIaBusca", 2);
const GRID = quote("visaoIaBusca", 9);

const PAID: Record<string, Paid> = {
  "AI check": {
    price: CHECK,
    ask: ({ accountId, profileId }) => verifyAccount(accountId, { searches: ["best bakery in austin", "birthday cakes in austin"], engines: ["google"], country: "US", key: KEY, confirmedCost: CHECK }, profileId),
  },
  "AI grid": {
    price: GRID,
    ask: ({ accountId, profileId }) => runAccountAiGrid(accountId, { prompt: "best bakery near me", engines: ["ai_mode"], size: 3, spacing: null, country: "US", center: AUSTIN, key: KEY, confirmedCost: GRID }, profileId),
  },
};

const answers = globalThis.fetch;
const asker = new AsyncLocalStorage<(ask: () => Promise<Response>) => Promise<Response>>();
globalThis.fetch = (address, init) => {
  const call = () => answers(address, init);
  return String(address).includes("dataforseo") ? (asker.getStore()?.(call) ?? call()) : call();
};

function gate() {
  let open = () => {};
  const passed = new Promise<void>((resolve) => (open = resolve));
  return { passed, open };
}

async function askTwiceAtOnce({ ask }: Paid, unanswered: number) {
  const business = await payingAccount();
  const [firstAsks, secondEnds] = [gate(), gate()];
  const first = asker.run(
    async (call) => {
      firstAsks.open();
      await secondEnds.passed;
      return call();
    },
    () => ask(business),
  );
  await firstAsks.passed;
  let failures = unanswered;
  const second = await asker.run(async (call) => (failures-- > 0 ? new Response("down", { status: 500 }) : call()), () => ask(business));
  secondEnds.open();
  return { first: (await first).ok, second: second.ok, spent: START_BALANCE - (await balanceOf(business.accountId)) };
}

for (const [name, paid] of Object.entries(PAID)) {
  describe(`an ${name} whose key comes again before it ends`, () => {
    it("is charged once when the result that was stored first has every answer", async () => {
      assert.deepEqual(await askTwiceAtOnce(paid, 0), { first: true, second: true, spent: paid.price });
    });

    it("costs nothing when the result that was stored first misses an answer", async () => {
      assert.deepEqual(await askTwiceAtOnce(paid, 1), { first: false, second: true, spent: 0 });
    });
  });
}
