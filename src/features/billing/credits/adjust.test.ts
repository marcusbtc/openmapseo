import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { adjustCredits, parseAdjustArgs } from "../../../../scripts/adjust-credits.mjs";

function prepare(dir: string) {
  const file = path.join(dir, "c.db");
  execFileSync("sqlite3", [
    file,
    `CREATE TABLE contas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, email TEXT);
     CREATE TABLE usuarios (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, nome TEXT NOT NULL, email TEXT NOT NULL UNIQUE, senha_hash TEXT NOT NULL, versao_sessao INTEGER NOT NULL DEFAULT 1);
     CREATE TABLE saldos_credito (account_id TEXT PRIMARY KEY, saldo INTEGER NOT NULL DEFAULT 0, atualizado_em DATETIME NOT NULL);
     CREATE TABLE movimentos_credito (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, tipo TEXT NOT NULL, creditos INTEGER NOT NULL, item TEXT NOT NULL, referencia TEXT NOT NULL, saldo_depois INTEGER NOT NULL, criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (account_id, referencia));
     INSERT INTO contas VALUES ('c1', 'Ada', 'ada@example.com');
     INSERT INTO usuarios VALUES ('u1', 'c1', 'Ada', 'ada@example.com', 'x', 1);`,
  ]);
  return { url: `file:${file}`, dbFile: file };
}

describe("credits:adjust", () => {
  it("reads email, credits and reason from argv and rejects the rest", () => {
    assert.deepEqual(parseAdjustArgs(["--email", "Ada@Example.com", "--credits", "50", "--reason", "engines-test"]), { email: "ada@example.com", credits: 50, reason: "engines-test" });
    assert.throws(() => parseAdjustArgs(["--email", "ada@example.com", "--credits", "0", "--reason", "x1"]));
    assert.throws(() => parseAdjustArgs(["--email", "ada@example.com", "--credits", "100001", "--reason", "x1"]));
    assert.throws(() => parseAdjustArgs(["--email", "ada@example.com", "--credits", "5", "--reason", "has space"]));
  });

  it("credits once per reason, with an adjustment entry; repeating does not credit again", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "adjust-"));
    try {
      const { url, dbFile } = prepare(dir);
      const a = await adjustCredits({ email: "ada@example.com", credits: 50, reason: "engines-test", url });
      assert.deepEqual(a, { credited: 50, balance: 50 });
      const b = await adjustCredits({ email: "ada@example.com", credits: 50, reason: "engines-test", url });
      assert.deepEqual(b, { credited: 0, balance: 50 });
      const rows = execFileSync("sqlite3", [dbFile, "SELECT tipo, creditos, referencia, saldo_depois FROM movimentos_credito;"], { encoding: "utf8" }).trim();
      assert.equal(rows, "ajuste|50|ajuste:engines-test|50");
      await assert.rejects(adjustCredits({ email: "nobody@example.com", credits: 5, reason: "x1", url }));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
