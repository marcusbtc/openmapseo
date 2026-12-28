import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { ACCOUNT_TABLES, deleteOrphanRows } from "../../../scripts/orphan-rows.mjs";

const Database = createRequire(import.meta.url)("better-sqlite3");

describe("rows left behind by deleted accounts", () => {
  it("go before the relation to the account is added, and the rows of living accounts stay", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "orphan-rows-"));
    const url = `file:${path.join(directory, "app.db")}`;
    try {
      assert.equal(await deleteOrphanRows({ url }), 0);
      const database = new Database(path.join(directory, "app.db"));
      const present = ACCOUNT_TABLES.slice(1);
      for (const table of present) database.exec(`CREATE TABLE "${table}" (account_id TEXT); INSERT INTO "${table}" VALUES ('alive'), ('gone')`);
      assert.equal(await deleteOrphanRows({ url }), 0);
      database.exec("CREATE TABLE contas (id TEXT PRIMARY KEY); INSERT INTO contas VALUES ('alive')");
      assert.equal(await deleteOrphanRows({ url }), present.length);
      assert.equal(await deleteOrphanRows({ url }), 0);
      for (const table of present) assert.deepEqual(database.prepare(`SELECT account_id FROM "${table}"`).all(), [{ account_id: "alive" }]);
      database.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
