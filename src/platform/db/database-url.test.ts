import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { databaseUrl, providerOf, schemaProvider, sqliteFileFromUrl } from "./database-url.mjs";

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

  it("names the provider of a database url", () => {
    assert.equal(providerOf("postgresql://user@host/db"), "postgresql");
    assert.equal(providerOf("postgres://user@host/db"), "postgresql");
    assert.equal(providerOf("file:./dados/app.db"), "sqlite");
    assert.equal(providerOf("mysql://host/db"), null);
  });

  it("reads the datasource provider out of a generated schema", () => {
    const schema = 'generator client {\n  provider = "prisma-client"\n}\n\ndatasource db {\n  provider = "postgresql"\n}\n';
    assert.equal(schemaProvider(schema), "postgresql");
    assert.equal(schemaProvider(schema.replace("postgresql", "sqlite")), "sqlite");
    assert.equal(schemaProvider(""), null);
  });

  it("the image keeps its default SQLite file on the mounted data volume", () => {
    const dockerfile = readFileSync("Dockerfile", "utf8");
    const compose = readFileSync("docker-compose.yml", "utf8");
    const workdir = dockerfile.match(/^WORKDIR (\S+)$/gm)?.at(-1)?.slice("WORKDIR ".length);
    const mount = compose.match(/"dados:([^"]+)"/)?.[1];
    assert.equal(mount, `${workdir}/dados`);
    assert.match(dockerfile, new RegExp(`DATABASE_URL=file:${mount}/app\\.db`));
    assert.doesNotMatch(dockerfile, /\/app\/dados/);
  });
});
