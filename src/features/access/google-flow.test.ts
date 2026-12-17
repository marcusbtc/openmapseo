import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";

import { fakeGoogle, GOOGLE_CLIENT_ID, googleSignIn, prepareDatabase, sessionCookieOf, stubNextRequest, TEST_BASE, setTestEnvironment, type GoogleProfile } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();
process.env.OPENMAPSEO_ADMINS = "boss@example.com";
const { directory, root } = prepareDatabase("google-flow-");
process.chdir(directory);

let profile: GoogleProfile = { sub: "0", email: "nobody@example.com", email_verified: true, name: "Nobody" };
fakeGoogle(() => profile);

const { db } = await import("@/platform/db/db");
const { authHandler } = await import("@/features/mcp-auth/endpoints");
const { signedInUser, sessionUser } = await import("@/platform/auth/session");
const { auth } = await import("@/platform/auth/auth");
const { setRequestCookie } = await import("@/platform/auth/request-stub");
const { INVITE_COOKIE, LEGACY_SESSION_COOKIE } = await import("./cookies");

let counter = 0;
function person(overrides: Partial<GoogleProfile> = {}): GoogleProfile {
  counter += 1;
  return { sub: `google-${counter}-${Date.now()}`, email: `person-${counter}-${Date.now()}@example.com`, email_verified: true, name: "Ada Lovelace", picture: "https://lh3.example/photo.png", ...overrides };
}

const signInWithGoogle = googleSignIn(authHandler, (who) => {
  profile = who;
});

const sessionCookie = sessionCookieOf;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

beforeEach(() => {
  process.env.OPEN_SIGNUP = "1";
  setRequestCookie("");
});

describe("Continue with Google", () => {
  it("sends the person to Google with this client and the Better Auth callback, asking only openid email profile", async () => {
    profile = person();
    const response = await authHandler(new Request(`${TEST_BASE}/api/auth/sign-in/social`, { method: "POST", headers: { "content-type": "application/json", origin: TEST_BASE }, body: JSON.stringify({ provider: "google", callbackURL: "/signed-in" }) }));
    const url = new URL(((await response.json()) as { url: string }).url);
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("client_id"), GOOGLE_CLIENT_ID);
    assert.equal(url.searchParams.get("redirect_uri"), `${TEST_BASE}/api/auth/callback/google`);
    assert.deepEqual(url.searchParams.get("scope")?.split(" ").sort(), ["email", "openid", "profile"]);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  });

  it("creates a user and a new account owned by that person for a new verified email", async () => {
    const who = person();
    const result = await signInWithGoogle(who);
    assert.equal(new URL(result.location, TEST_BASE).pathname, "/signed-in");
    const user = await db.user.findUniqueOrThrow({ where: { email: who.email }, include: { account: true, authAccounts: true } });
    assert.equal(user.role, "dono");
    assert.equal(user.emailConfirmed, true);
    assert.equal(user.name, "Ada Lovelace");
    assert.equal(user.profilePhoto, "https://lh3.example/photo.png");
    assert.equal(user.account.email, who.email);
    assert.deepEqual(user.authAccounts.map((account) => [account.providerId, account.providerAccountId]), [["google", who.sub]]);
    assert.ok(sessionCookie(result.cookie));
  });

  it("links an existing user with the same email instead of creating another account", async () => {
    const who = person();
    const account = await db.account.create({ data: { name: "Old bakery" } });
    const old = await db.user.create({ data: { accountId: account.id, name: "Old Name", email: who.email, passwordHash: "scrypt.old.hash", emailConfirmed: false, role: "dono" } });
    const result = await signInWithGoogle(who);
    assert.equal(new URL(result.location, TEST_BASE).pathname, "/signed-in");
    const users = await db.user.findMany({ where: { email: who.email }, include: { authAccounts: true } });
    assert.equal(users.length, 1);
    assert.equal(users[0]!.id, old.id);
    assert.equal(users[0]!.accountId, account.id);
    assert.equal(users[0]!.emailConfirmed, true);
    assert.equal(users[0]!.authAccounts.length, 1);
    const again = await signInWithGoogle(who);
    assert.equal(new URL(again.location, TEST_BASE).pathname, "/signed-in");
    assert.equal(await db.authAccount.count({ where: { userId: old.id } }), 1);
  });

  it("refuses an email Google did not verify", async () => {
    const who = person({ email_verified: false });
    const result = await signInWithGoogle(who);
    const landing = new URL(result.location, TEST_BASE);
    assert.equal(landing.pathname, "/login");
    assert.equal(landing.searchParams.get("error"), "google_unverified");
    assert.equal(await db.user.count({ where: { email: who.email } }), 0);
    assert.equal(sessionCookie(result.cookie), "");
  });

  it("with sign-up closed, refuses a new email and still lets an existing person in", async () => {
    process.env.OPEN_SIGNUP = "";
    const stranger = person();
    const refused = await signInWithGoogle(stranger);
    assert.equal(new URL(refused.location, TEST_BASE).searchParams.get("error"), "signup_closed");
    assert.equal(await db.user.count({ where: { email: stranger.email } }), 0);
    const known = person();
    const account = await db.account.create({ data: { name: "Known" } });
    await db.user.create({ data: { accountId: account.id, name: "Known", email: known.email, role: "dono" } });
    const allowed = await signInWithGoogle(known);
    assert.equal(new URL(allowed.location, TEST_BASE).pathname, "/signed-in");
  });

  it("accepts an invite when the invited person signs in with that Google email, even with sign-up closed", async () => {
    process.env.OPEN_SIGNUP = "";
    const invited = person();
    const agency = await db.account.create({ data: { name: "Agency" } });
    const profileRow = await db.googleProfile.create({ data: { accountId: agency.id, name: "Client bakery", active: true, source: "manual" } });
    const token = "invite-token-" + "x".repeat(24);
    const { sha256 } = await import("@/platform/crypto/crypto");
    await db.teamInvite.create({ data: { accountId: agency.id, email: invited.email, role: "analista", profilesJson: JSON.stringify([profileRow.id]), hash: sha256(token), expiresAt: new Date(Date.now() + 86_400_000) } });
    const result = await signInWithGoogle(invited, `${INVITE_COOKIE}=${token}`);
    assert.equal(new URL(result.location, TEST_BASE).pathname, "/signed-in");
    const user = await db.user.findUniqueOrThrow({ where: { email: invited.email }, include: { profileAccesses: true } });
    assert.equal(user.accountId, agency.id);
    assert.equal(user.role, "analista");
    assert.deepEqual(user.profileAccesses.map((access) => access.profileId), [profileRow.id]);
    assert.ok((await db.teamInvite.findFirstOrThrow({ where: { email: invited.email } })).acceptedAt);
    assert.equal(await db.account.count({ where: { email: invited.email } }), 0);
  });

  it("refuses an invite link used with a different Google email", async () => {
    const agency = await db.account.create({ data: { name: "Agency two" } });
    const token = "invite-token-" + "y".repeat(24);
    const { sha256 } = await import("@/platform/crypto/crypto");
    await db.teamInvite.create({ data: { accountId: agency.id, email: "invited-elsewhere@example.com", role: "gerente", profilesJson: "[]", hash: sha256(token), expiresAt: new Date(Date.now() + 86_400_000) } });
    const other = person();
    const result = await signInWithGoogle(other, `${INVITE_COOKIE}=${token}`);
    assert.equal(new URL(result.location, TEST_BASE).searchParams.get("error"), "invite_mismatch");
    assert.equal(await db.user.count({ where: { email: other.email } }), 0);
  });
});

describe("the session after Google sign-in", () => {
  it("is read by server components and server actions through sessionUser, with the admin flag from OPENMAPSEO_ADMINS and the paywall for a new account", async () => {
    const boss = person({ email: "boss@example.com" });
    const result = await signInWithGoogle(boss);
    setRequestCookie(sessionCookie(result.cookie));
    const user = await signedInUser();
    assert.equal(user?.email, "boss@example.com");
    assert.equal((await sessionUser())?.id, user?.id);
    assert.equal((await auth())?.user.role, "SUPER_ADMIN");
    const member = await signInWithGoogle(person());
    setRequestCookie(sessionCookie(member.cookie));
    assert.ok(await signedInUser());
    await assert.rejects(sessionUser(), (error: Error & { digest?: string }) => String(error.digest).includes(";/activate;"));
    process.env.BILLING = "off";
    try {
      assert.equal((await auth())?.user.role, "CLIENT_ADMIN");
    } finally {
      delete process.env.BILLING;
    }
  });

  it("ends on sign-out", async () => {
    const result = await signInWithGoogle(person());
    const cookie = sessionCookie(result.cookie);
    setRequestCookie(cookie);
    assert.ok(await signedInUser());
    const out = await authHandler(new Request(`${TEST_BASE}/api/auth/sign-out`, { method: "POST", headers: { cookie, origin: TEST_BASE, "content-type": "application/json" }, body: "{}" }));
    assert.equal(out.status, 200);
    assert.equal(await signedInUser(), null);
  });

  it("ignores the old app_sessao cookie and forged session cookies without failing", async () => {
    setRequestCookie(`${LEGACY_SESSION_COOKIE}=user123.1.9999999999.c2lnbmF0dXJl`);
    assert.equal(await signedInUser(), null);
    setRequestCookie("__Secure-openmapseo.session_token=forged.value; openmapseo.session_token=forged.value");
    assert.equal(await signedInUser(), null);
  });

  it("ends when the user is deleted, which also removes their Better Auth sessions and accounts", async () => {
    const result = await signInWithGoogle(person());
    const cookie = sessionCookie(result.cookie);
    setRequestCookie(cookie);
    const user = await signedInUser();
    assert.ok(user);
    const { removeAccountData } = await import("@/features/account/delete-account");
    await removeAccountData(user.accountId);
    assert.equal(await db.authSession.count({ where: { userId: user.id } }), 0);
    assert.equal(await db.authAccount.count({ where: { userId: user.id } }), 0);
    assert.equal(await signedInUser(), null);
  });
});
