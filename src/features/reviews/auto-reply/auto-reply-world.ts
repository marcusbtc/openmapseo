import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach } from "node:test";
import { fileURLToPath } from "node:url";

import type { AiAnswer, AiConfig } from "@/platform/ai/text";
import type { LocationsGoogle } from "@/platform/google-business/replies";

import type { ReviewInput } from "@/platform/google-business/replies-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "auto-reply-"));
process.env.DATABASE_URL = `file:${path.join(directory, "reviews.db")}`;
process.env.ANTHROPIC_API_KEY = "test-key";
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, stdio: "ignore" });
process.chdir(directory);

export const { db } = await import("@/platform/db/db");
const { LocalPostsError } = await import("@/platform/google-business/local-posts-api");
const { readAutoReplies, turnOnAutoReply } = await import("./auto-reply");
const { autoProgress } = await import("./auto-reply-model");
const { inboxProfiles, storeReviews } = await import("../inbox/inbox-store");
const { pacer } = await import("../sync/throttle");

export const HOUR = 3_600_000;
export const START = Date.parse("2027-01-10T12:00:00Z");
let clock = START;
export const now = () => new Date(clock);
export const wait = (ms: number) => (clock += ms);

afterEach(async () => {
  clock = START;
  await db.reviewAutoReply.deleteMany();
  await db.profileReview.deleteMany();
});
after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

type Hooks = { read?: (name: string, call: number) => unknown; reply?: (name: string) => unknown; ask?: (call: number) => unknown };

export function world(hooks: Hooks = {}) {
  const reviews = new Map<string, ReviewInput>();
  const sent: Array<{ name: string; text: string }> = [];
  const asked: string[] = [];
  let reads = 0;
  let answer = (): AiAnswer => ({ ok: true, text: "Thank you for the visit, we hope to see you again soon.", inputTokens: 1, outputTokens: 1 });
  const google: LocationsGoogle = {
    list: async () => [...reviews.values()],
    read: async (_location, name) => {
      reads += 1;
      await hooks.read?.(name, reads);
      const found = reviews.get(name);
      if (!found) throw new LocalPostsError("nao_encontrado");
      return { ...found };
    },
    reply: async (_location, name, text) => {
      await hooks.reply?.(name);
      sent.push({ name, text });
      reviews.set(name, { ...reviews.get(name)!, respostaGoogle: text });
      return text;
    },
  };
  const clockPace = pacer({ now: () => 0, sleep: async () => undefined }, 0, 0);
  const deps = {
    draft: {
      config: { provider: "anthropic", apiKey: "test-key", model: "test" } as AiConfig | null,
      ask: async (_config: unknown, request: { user: string }) => {
        asked.push(request.user);
        await hooks.ask?.(asked.length);
        return answer();
      },
      now,
    },
    publish: { open: async <T,>(_accountId: string, run: (g: LocationsGoogle) => Promise<T>) => run(google), pace: clockPace, now },
  };
  return { reviews, sent, asked, deps, hooks, answerWith: (next: () => AiAnswer) => (answer = next) };
}

type World = ReturnType<typeof world>;

let serial = 0;

export async function shop(balance = 20) {
  serial += 1;
  const { id: accountId } = await db.account.create({ data: { name: `Agency ${serial}` } });
  const location = `accounts/9/locations/shop${serial}`;
  await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "google_empresa", googleLocation: location, favorite: true, site: "https://bakery.example" } });
  await db.creditBalance.create({ data: { accountId, balance } });
  await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: "unused", externalAccountId: location, displayName: "Bakery", validatedAt: new Date(START) } });
  const profiles = await inboxProfiles(accountId);
  const profile = profiles[0]!;
  const turnOn = async () => assert.deepEqual(await turnOnAutoReply(accountId, profile, { language: "en", expectedCredits: 1 }, now()), { ok: true });
  const balanceNow = async () => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
  const state = async () => (await readAutoReplies(accountId, profiles, now())).settings[0]!;
  return { accountId, location, profile, profiles, turnOn, balanceNow, state };
}

type Shop = Awaited<ReturnType<typeof shop>>;

export async function arrives(place: Shop, google: World, id: string, options: Partial<ReviewInput> & { at?: number } = {}): Promise<string> {
  const { at, ...fields } = options;
  const review: ReviewInput = { id: `${place.location}/reviews/${id}`, autor: `Client ${id}`, estrelas: 5, texto: `Great bread ${id}`, criadaEm: new Date(at ?? clock + 1000).toISOString(), respostaGoogle: null, ...fields };
  google.reviews.set(review.id, review);
  await storeReviews(place.accountId, place.location, [review], now());
  return review.id;
}

export const row = (reviewName: string) => db.profileReview.findFirstOrThrow({ where: { reviewName } });
export const progress = async (reviewName: string) => {
  const record = autoProgress(await row(reviewName));
  return record.step === "held" ? record.reason : record.step;
};
export const movements = (accountId: string) => db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { type: true, credits: true } });
export const nextHour = () => wait(HOUR);
