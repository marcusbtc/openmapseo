import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "onboarding-"));
process.env.DATABASE_URL = `file:${path.join(directory, "onboarding.db")}`;
for (const name of ["BILLING", "DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"]) delete process.env[name];
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { dismissPlan, markToolDone, readOnboarding, saveAnswers, saveStep, skipStep } = await import("./store");
const { listKeywordLists, readKeywordList } = await import("@/features/keyword-lists/store");
const { mainBusinessId } = await import("@/features/businesses/main-id");
const { readOffers, saveAccountOffer } = await import("@/features/offers/store");
const { readOpenPlan } = await import("./open-plan");

const LIST = "First keywords";
const same = (key: string) => key;
const newAccount = async () => (await db.account.create({ data: { name: "Bakery" } })).id;

async function answerAll(accountId: string) {
  await saveStep(accountId, "who", { audience: "own" }, LIST);
  await saveStep(accountId, "type", { businessType: "food" }, LIST);
  await saveStep(accountId, "offer", { keywords: ["pizza", "sushi"] }, LIST);
  await saveStep(accountId, "goal", { goal: "rank" }, LIST);
  return saveStep(accountId, "company", { businessName: "Bella Pizza", city: "Austin", site: "bella.com" }, LIST);
}

async function listOf(accountId: string) {
  const lists = await listKeywordLists(accountId);
  const details = await Promise.all(lists.map((list) => readKeywordList(accountId, list.id, null)));
  return details.map((list) => ({ name: list!.name, profileId: list!.profileId, keywords: list!.items.map((item) => item.keyword).sort() }));
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("the answers of the quiz", () => {
  it("are saved one by one, so the person can leave and continue later", async () => {
    const accountId = await newAccount();
    assert.deepEqual(await saveStep(accountId, "who", { audience: "own" }, LIST), { ok: true, next: "type" });
    assert.deepEqual(await saveStep(accountId, "type", { businessType: "food" }, LIST), { ok: true, next: "offer" });
    const { answers, progress } = await readOnboarding(accountId);
    assert.deepEqual([answers.audience, answers.businessType, progress.step, progress.completed], ["own", "food", "offer", false]);
  });

  it("are not saved when they are wrong", async () => {
    const accountId = await newAccount();
    assert.deepEqual(await saveStep(accountId, "who", {}, LIST), { ok: false, error: "choose" });
    assert.equal((await readOnboarding(accountId)).started, false);
  });

  it("end in a business, a keyword list and an open plan", async () => {
    const accountId = await newAccount();
    assert.deepEqual(await answerAll(accountId), { ok: true, next: "plan" });
    const onboarding = await readOnboarding(accountId);
    assert.equal(onboarding.business?.name, "Bella Pizza");
    assert.deepEqual(await listOf(accountId), [{ name: LIST, profileId: onboarding.business!.id, keywords: ["pizza", "sushi"] }]);
    const plan = await readOpenPlan(accountId, onboarding, same);
    assert.deepEqual(plan?.steps.map((step) => step.tool), ["grid", "posts", "competitors"]);
  });

  it("belong to one account", async () => {
    const accountId = await newAccount();
    await answerAll(await newAccount());
    assert.equal((await readOnboarding(accountId)).started, false);
  });

  it("can all be skipped, without a business or a list", async () => {
    const accountId = await newAccount();
    const seen: string[] = [];
    let step = "who";
    while (step !== "plan") {
      const outcome = await skipStep(accountId, step as "who", LIST);
      assert.ok(outcome.ok);
      step = outcome.next;
      seen.push(step);
    }
    assert.deepEqual(seen, ["type", "offer", "goal", "company", "plan"]);
    const onboarding = await readOnboarding(accountId);
    assert.deepEqual([onboarding.progress.completed, onboarding.business], [true, null]);
    assert.deepEqual(await listOf(accountId), []);
    assert.equal((await readOpenPlan(accountId, onboarding, same))?.steps[0]?.tool, "connect");
  });
});

describe("a change after the end", () => {
  it("updates the same keyword list and the same business", async () => {
    const accountId = await newAccount();
    await answerAll(accountId);
    assert.deepEqual(await saveStep(accountId, "offer", { keywords: ["pizza", "brunch"] }, LIST), { ok: true, next: "plan" });
    assert.deepEqual((await listOf(accountId)).map((list) => list.keywords), [["brunch", "pizza"]]);
    await saveStep(accountId, "company", { businessName: "Bella Trattoria", city: "Austin" }, LIST);
    const active = await db.googleProfile.findMany({ where: { accountId, active: true }, select: { name: true } });
    assert.deepEqual(active, [{ name: "Bella Trattoria" }]);
  });
});

describe("a business corrected in the setup", () => {
  const typed = { businessName: "My bakery", city: "Austin", site: "", mapsLink: "", storefront: false };
  const onMaps = { ...typed, mapsLink: "https://www.google.com/maps/place/My+bakery/@30.2,-97.7,17z", storefront: true };
  const productsOf = async (accountId: string) => {
    const reading = await readOffers(accountId, await mainBusinessId(accountId));
    return reading.ok ? reading.offers.products.map(({ name }) => name) : null;
  };

  it("keeps its products, whether it goes to Google Maps or comes back", async () => {
    const accountId = await newAccount();
    await saveStep(accountId, "who", { audience: "own" }, LIST);
    assert.ok((await saveStep(accountId, "company", typed, LIST)).ok);
    const first = (await mainBusinessId(accountId))!;
    await saveAccountOffer(accountId, first, "products", null, { name: "Rye bread", description: "", price: "" }, "p1");
    assert.ok((await saveStep(accountId, "company", onMaps, LIST)).ok);
    assert.notEqual(await mainBusinessId(accountId), first);
    assert.deepEqual(await productsOf(accountId), ["Rye bread"]);
    assert.ok((await saveStep(accountId, "company", typed, LIST)).ok);
    assert.deepEqual(await productsOf(accountId), ["Rye bread"]);
  });

  it("does not give its services to another business when both stay in use", async () => {
    const accountId = await newAccount();
    await saveStep(accountId, "who", { audience: "own" }, LIST);
    assert.ok((await saveStep(accountId, "company", onMaps, LIST)).ok);
    const first = (await mainBusinessId(accountId))!;
    await db.googleProfile.update({ where: { id: first }, data: { googleLocation: "accounts/1/locations/1" } });
    await saveAccountOffer(accountId, first, "services", null, { name: "Rye bread class", description: "", price: "" }, "s1");
    const clinic = { ...onMaps, businessName: "My clinic", mapsLink: "https://www.google.com/maps/place/My+clinic/@30.3,-97.8,17z" };
    assert.ok((await saveStep(accountId, "company", clinic, LIST)).ok);
    const active = await db.googleProfile.findMany({ where: { accountId, active: true }, select: { id: true } });
    const services = await Promise.all(
      active.map(async ({ id }) => {
        const reading = await readOffers(accountId, id);
        return [id === first, reading.ok ? reading.offers.services.map(({ name }) => name) : null];
      }),
    );
    assert.deepEqual(services.sort(), [
      [false, []],
      [true, ["Rye bread class"]],
    ]);
  });
});

describe("an online store without a storefront", () => {
  it("is saved as typed and never looked up on Google Maps", async () => {
    const accountId = await newAccount();
    await saveStep(accountId, "who", { audience: "shop" }, LIST);
    await saveStep(accountId, "type", { businessType: "fashion" }, LIST);
    const saved = await saveStep(accountId, "company", { businessName: "Loom", city: "Austin", site: "loom.com" }, LIST);
    assert.deepEqual(saved, { ok: true, next: "plan" });
    const profile = await db.googleProfile.findFirstOrThrow({ where: { accountId } });
    assert.deepEqual([profile.name, profile.source, profile.placeId], ["Loom", "manual", null]);
  });
});

describe("the plan on Home", () => {
  it("closes when its steps are done or when the person hides it", async () => {
    const accountId = await newAccount();
    await answerAll(accountId);
    await markToolDone(accountId, "grid");
    await markToolDone(accountId, "not-a-tool");
    assert.equal((await readOpenPlan(accountId, await readOnboarding(accountId), same))?.done, 1);
    await dismissPlan(accountId);
    assert.equal(await readOpenPlan(accountId, await readOnboarding(accountId), same), null);
  });

  it("marks a step done when the tool was used", async () => {
    const accountId = await newAccount();
    await saveAnswers(accountId, { who: { audience: "agency" }, goal: { goal: "lead" }, type: { businessType: "dent" }, city: { city: "Austin" } }, LIST);
    const before = await readOpenPlan(accountId, await readOnboarding(accountId), same);
    assert.deepEqual(before?.steps.map((step) => step.done), [false, false, false]);
    await db.leadSearch.create({ data: { accountId, key: "search", term: "dentist", city: "Austin", limit: 20, found: 0, refunded: 0, cost: 0, result: [] } });
    const later = await readOpenPlan(accountId, await readOnboarding(accountId), same);
    assert.deepEqual(later?.steps.map((step) => step.done), [true, false, false]);
  });
});

describe("answers sent together", () => {
  it("name the first one that does not fit and save nothing", async () => {
    const accountId = await newAccount();
    assert.deepEqual(await saveAnswers(accountId, { who: { audience: "own" }, type: { businessType: "fashion" } }, LIST), { ok: false, step: "type" });
    assert.equal((await readOnboarding(accountId)).started, false);
  });

  it("finish the quiz and keep what was not sent", async () => {
    const accountId = await newAccount();
    await answerAll(accountId);
    assert.deepEqual(await saveAnswers(accountId, { goal: { goal: "reviews" } }, LIST), { ok: true });
    const { answers, progress } = await readOnboarding(accountId);
    assert.deepEqual([answers.goal, answers.keywords, progress.completed], ["reviews", ["pizza", "sushi"], true]);
  });
});
