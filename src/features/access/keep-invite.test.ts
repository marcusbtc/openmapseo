import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, describe, it } from "node:test";

const { db } = await import("@/platform/db/db");
const { POST } = await import("@/app/invite/[token]/keep/route");

after(removeTestDatabase);

const ask = (token: string) => POST(new Request("https://example.com", { method: "POST" }), { params: Promise.resolve({ token }) });

async function invitation(token: string, expiresAt: Date) {
  const account = await db.account.create({ data: { name: "Bakery" } });
  await db.teamInvite.create({ data: { accountId: account.id, email: "carla@example.com", role: "analista", hash: createHash("sha256").update(token).digest("hex"), expiresAt } });
}

describe("an invitation opened to sign in with an email code", () => {
  it("is remembered in a cookie that scripts cannot read, until the code arrives", async () => {
    const token = "open-invitation-0123456789";
    await invitation(token, new Date(Date.now() + 60_000));
    const response = await ask(token);
    assert.equal(response.status, 204);
    const cookie = response.headers.get("set-cookie") ?? "";
    assert.match(cookie, new RegExp(`^oms_invite=${token}; Path=/;.*Max-Age=900;.*HttpOnly; SameSite=lax$`));
  });

  it("is refused when it expired or never existed", async () => {
    const token = "late-invitation-0123456789";
    await invitation(token, new Date(Date.now() - 1000));
    for (const refused of [token, "unknown-invitation-0123456789", "short"]) {
      const response = await ask(refused);
      assert.equal(response.status, 410);
      assert.equal(response.headers.get("set-cookie"), null);
    }
  });
});
