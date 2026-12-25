import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { roleOf } from "./admin-role";

describe("admin flag", () => {
  let previous: string | undefined;
  beforeEach(() => {
    previous = process.env.OPENMAPSEO_ADMINS;
    process.env.OPENMAPSEO_ADMINS = " ada@example.com , ops@example.com";
  });
  afterEach(() => {
    if (previous === undefined) delete process.env.OPENMAPSEO_ADMINS;
    else process.env.OPENMAPSEO_ADMINS = previous;
  });

  it("marks the listed emails as admins in any letter case", () => {
    assert.equal(roleOf("ada@example.com"), "SUPER_ADMIN");
    assert.equal(roleOf(" OPS@example.com "), "SUPER_ADMIN");
  });

  it("leaves every other email a regular member", () => {
    assert.equal(roleOf("member@example.com"), "CLIENT_ADMIN");
    process.env.OPENMAPSEO_ADMINS = "";
    assert.equal(roleOf("ada@example.com"), "CLIENT_ADMIN");
  });
});
