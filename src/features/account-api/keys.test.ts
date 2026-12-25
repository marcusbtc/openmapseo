import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createKey, db } from "./live-test-account";

const { createAccountKey, listActiveKeys, MAX_ACTIVE_KEYS } = await import("./keys");

async function accountOfTwo() {
  const { id } = await db.account.create({ data: { name: "Agency" } });
  const person = (name: string) => db.user.create({ data: { accountId: id, name, email: `${name}-${id}@example.com`, passwordHash: "unused", role: "dono" } });
  const [ada, grace] = [await person("ada"), await person("grace")];
  return { id, ada: ada.id, grace: grace.id };
}

describe("active keys of an account", () => {
  it("are those of its people and those with no recorded person", async () => {
    const { id, ada, grace } = await accountOfTwo();
    await createKey(id, "ada", ada);
    await createKey(id, "grace", grace);
    await createKey(id, "unnamed", null);
    await db.user.delete({ where: { id: grace } });
    assert.deepEqual((await listActiveKeys(id)).map((key) => key.name).sort(), ["ada", "unnamed"]);
  });

  it("leave room for a new key once the person who created the others left", async () => {
    const { id, ada, grace } = await accountOfTwo();
    for (let n = 0; n < MAX_ACTIVE_KEYS; n += 1) await createKey(id, `grace ${n}`, grace);
    assert.deepEqual(await createAccountKey(id, ada, "agent", ["read"]), { ok: false, code: "max" });
    await db.user.delete({ where: { id: grace } });
    assert.equal((await createAccountKey(id, ada, "agent", ["read"])).ok, true);
  });
});
