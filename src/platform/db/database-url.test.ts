import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { sqliteFileFromUrl, databaseUrl } from "./database-url.mjs";

describe("database URL", () => {
  it("DATABASE_URL wins, otherwise dados/app.db", () => {
    assert.equal(databaseUrl({ env: { DATABASE_URL: " file:./outro.db " } }), "file:./outro.db");
    assert.equal(databaseUrl({ env: {} }), "file:./dados/app.db");
  });

  it("reads the file path out of a sqlite url", () => {
    assert.equal(sqliteFileFromUrl("file:/app/dados/app.db?connection_limit=1"), "/app/dados/app.db");
    assert.equal(sqliteFileFromUrl("postgresql://x"), null);
  });

  it("build and runtime use the same resolver", () => {
    for (const file of ["scripts/db.mjs", "scripts/setup.mjs", "prisma.config.ts", "src/platform/db/db.ts"]) {
      assert.match(readFileSync(file, "utf8"), /databaseUrl/);
    }
    assert.doesNotMatch(readFileSync("scripts/db.mjs", "utf8"), /URL_PADRAO/);
    assert.doesNotMatch(readFileSync("prisma.config.ts", "utf8"), /garimpo\.db/);
  });
});
