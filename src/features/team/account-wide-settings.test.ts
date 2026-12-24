import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";

import { fakeGoogle, googleSignIn, prepareDatabase, setTestEnvironment, stubNextRequest, TEST_BASE, type GoogleProfile } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();
process.env.BILLING = "off";
process.env.APP_SECRET ??= "a-secret-only-for-this-test";
const { directory, root } = prepareDatabase("account-wide-");
process.chdir(directory);

let profile: GoogleProfile = { sub: "0", email: "nobody@example.com", email_verified: true, name: "Nobody" };
fakeGoogle(() => profile);

const { db } = await import("@/platform/db/db");
const { authHandler } = await import("@/features/mcp-auth/endpoints");
const { setRequestCookie } = await import("@/platform/auth/request-stub");
const { saveAutoSyncAction } = await import("@/features/reviews/inbox/inbox-actions");
const startRoute = await import("@/app/api/extension/start/route");

const signIn = googleSignIn(authHandler, (who) => {
  profile = who;
});

const sessions = { owner: "", manager: "", analyst: "", viewer: "" };
let accountId = "";

async function member(role: keyof typeof sessions, own: string[]): Promise<void> {
  const email = `${role}-${Date.now()}@example.com`;
  const user = await db.user.create({ data: { accountId, name: role, email, passwordHash: "scrypt.unused.hash", emailConfirmed: true, role: role === "owner" ? "dono" : role === "manager" ? "gerente" : role === "analyst" ? "analista" : "leitor" } });
  for (const profileId of own) await db.profileAccess.create({ data: { userId: user.id, profileId } });
  sessions[role] = (await signIn({ sub: `sub-${role}`, email, email_verified: true, name: role })).session;
}

async function refusal(run: () => Promise<unknown>): Promise<string> {
  const thrown = await run().then(
    () => null,
    (error: unknown) => error as { digest?: string; message?: string },
  );
  return String(thrown?.digest ?? thrown?.message ?? "");
}

function autoSyncForm(frequency: string): FormData {
  const form = new FormData();
  form.set("frequency", frequency);
  form.set("back", "/app/reviews/all");
  return form;
}

function startRequest(): Request {
  return new Request(`${TEST_BASE}/api/extension/start`, {
    method: "POST",
    headers: { origin: `chrome-extension://${"a".repeat(32)}`, "content-type": "application/json" },
    body: JSON.stringify({ place: "cid:43598336603127540", depth: "quick", credits: null }),
  });
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

beforeEach(() => setRequestCookie(""));

describe("settings that act on the whole account", () => {
  before(async () => {
    accountId = (await db.account.create({ data: { name: "Agency" } })).id;
    const add = (name: string, googleLocation: string, favorite = false) => db.googleProfile.create({ data: { accountId, name, source: "google_empresa", googleLocation, favorite } });
    await add("Main bakery", "accounts/9/locations/main", true);
    const own = await add("Own bakery", "accounts/9/locations/own");
    await member("owner", []);
    await member("manager", []);
    await member("analyst", [own.id]);
    await member("viewer", [own.id]);
  });

  it("keeps the automatic review fetch unchanged when a member limited to some businesses sends it", async () => {
    setRequestCookie(sessions.analyst);
    assert.match(await refusal(() => saveAutoSyncAction(autoSyncForm("off"))), /erro=dono/);
    assert.equal(await db.reviewAutoSync.findUnique({ where: { accountId } }), null);
  });

  it("lets the owner and a manager change the automatic review fetch", async () => {
    for (const [who, frequency] of [["owner", "off"], ["manager", "every_6_hours"]] as const) {
      setRequestCookie(sessions[who]);
      assert.doesNotMatch(await refusal(() => saveAutoSyncAction(autoSyncForm(frequency))), /erro=/, who);
      assert.equal((await db.reviewAutoSync.findUnique({ where: { accountId } }))?.frequency, frequency, who);
    }
  });

  it("starts an analysis from the extension only for people who may run one", async () => {
    setRequestCookie(sessions.viewer);
    const refused = await startRoute.POST(startRequest());
    assert.equal(refused.status, 403);
    assert.equal(((await refused.json()) as { code?: string }).code, "role");
    for (const who of ["owner", "manager", "analyst"] as const) {
      setRequestCookie(sessions[who]);
      const answer = await startRoute.POST(startRequest());
      assert.equal(answer.status, 200, who);
      assert.match(((await answer.json()) as { openUrl?: string }).openUrl ?? "", /^\/app\/pre-analysis\?.*start=/, who);
    }
  });
});
