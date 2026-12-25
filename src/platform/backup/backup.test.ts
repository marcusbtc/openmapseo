import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";


import { sqliteDatabaseFile, verifyBackup, createBackup, listBackups, backupFileName, restoreBackup, rotateBackups } from "../../../scripts/backup.mjs";

type Store = {
  pragma(sql: string, options?: { simple: boolean }): unknown;
  exec(sql: string): void;
  prepare(sql: string): { run(...values: unknown[]): unknown; get(...values: unknown[]): unknown };
  transaction<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void;
  close(): void;
};
const Database = createRequire(import.meta.url)("better-sqlite3") as new (file: string, options?: { readonly?: boolean }) => Store;

function prepare(dir: string) {
  const file = path.join(dir, "vivo.db");
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE saldos_credito (account_id TEXT PRIMARY KEY, saldo INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE movimentos_credito (id INTEGER PRIMARY KEY, account_id TEXT NOT NULL, creditos INTEGER NOT NULL, obs TEXT);
    CREATE TABLE recargas_credito (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, creditos INTEGER NOT NULL);
    INSERT INTO saldos_credito VALUES ('c1', 0);
    INSERT INTO recargas_credito VALUES ('r1', 'c1', 350);`);
  const move = db.transaction((credits: number) => {
    db.prepare("INSERT INTO movimentos_credito (account_id, creditos, obs) VALUES ('c1', ?, ?)").run(credits, "x".repeat(2000));
    db.prepare("UPDATE saldos_credito SET saldo = saldo + ? WHERE account_id = 'c1'").run(credits);
  });
  for (let i = 0; i < 300; i += 1) move(1);
  return { url: `file:${file}`, file: file, db, move };
}

const temporaryFolder = () => mkdtempSync(path.join(tmpdir(), "backup-"));

describe("backup do SQLite", () => {
  it("a backup taken during writes opens intact and from a single instant", async () => {
    const dir = temporaryFolder();
    const { url, db, move } = prepare(dir);
    try {
      let steps = 0;
      let writtenItems = 0;
      const r = await createBackup({
        url,
        destination: path.join(dir, "bk"),
        onProgress: () => {
          steps += 1;
          if (writtenItems < 40) {
            move(1);
            writtenItems += 1;
          }
          return 20;
        },
      });
      assert.ok(steps > 1, "a cópia precisa ter mais de um passo para o teste valer");
      assert.equal(writtenItems, 40);

      const copy = new Database(r.file, { readonly: true });
      try {
        assert.equal(copy.pragma("integrity_check", { simple: true }), "ok");
        const balance = (copy.prepare("SELECT saldo FROM saldos_credito WHERE account_id = 'c1'").get() as { saldo: number }).saldo;
        const statement = copy.prepare("SELECT COUNT(*) AS n, SUM(creditos) AS soma FROM movimentos_credito").get() as { n: number; soma: number };
        assert.equal(balance, statement.soma);
        assert.equal(balance, statement.n);
        assert.ok(statement.n >= 300 && statement.n <= 340);
      } finally {
        copy.close();
      }
      assert.deepEqual(readdirSync(path.join(dir, "bk")), [path.basename(r.file)]);

      const checked = await verifyBackup({ url, file: r.file });
      assert.equal(checked.ok, true, checked.problems.join("; "));
      assert.deepEqual(checked.tables.map((t) => t.table), ["saldos_credito", "movimentos_credito", "recargas_credito"]);
      assert.equal(checked.tables[1]?.live, 340);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the name carries date and time, and rotation removes only the surplus", async () => {
    const dir = temporaryFolder();
    const { url, db } = prepare(dir);
    try {
      const bk = path.join(dir, "bk");
      assert.equal(backupFileName(new Date("2026-12-08T09:05:03Z")), "backup-20261208-090503.db");
      const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
      for (const day of days.slice(0, 3)) await createBackup({ url, destination: bk, keep: 3, now: new Date(`${day}T03:00:00Z`) });
      writeFileSync(path.join(bk, "anotacao.txt"), "não é backup");
      writeFileSync(path.join(bk, "backup-manual.db"), "nome fora do padrão");
      assert.equal(listBackups(bk).length, 3);

      const r = await createBackup({ url, destination: bk, keep: 3, now: new Date("2026-12-04T03:00:00Z") });
      assert.deepEqual(r.deleted, ["backup-20261201-030000.db"]);
      assert.deepEqual(listBackups(bk), ["backup-20261204-030000.db", "backup-20261203-030000.db", "backup-20261202-030000.db"]);
      assert.ok(existsSync(path.join(bk, "anotacao.txt")));
      assert.ok(existsSync(path.join(bk, "backup-manual.db")));

      assert.deepEqual(rotateBackups(bk, 5), []);
      assert.throws(() => rotateBackups(bk, 0));
      assert.equal(listBackups(bk).length, 3);
      await assert.rejects(createBackup({ url, destination: bk, keep: 3, now: new Date("2026-12-04T03:00:00Z") }), /already exists/);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rotation keeps the backup just written when the clock is behind the newest backups", async () => {
    const dir = temporaryFolder();
    const { url, db } = prepare(dir);
    try {
      const bk = path.join(dir, "bk");
      for (const day of ["2027-01-01", "2027-01-02", "2027-01-03"]) await createBackup({ url, destination: bk, keep: 3, now: new Date(`${day}T03:00:00Z`) });

      const r = await createBackup({ url, destination: bk, keep: 3, now: new Date("2026-12-01T03:00:00Z") });
      assert.ok(existsSync(r.file), `${path.basename(r.file)} was returned but rotation deleted it`);
      assert.deepEqual(r.deleted, ["backup-20270101-030000.db"]);
      assert.deepEqual(listBackups(bk), ["backup-20270103-030000.db", "backup-20270102-030000.db", "backup-20261201-030000.db"]);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the check flags a truncated backup, one from another database and one without the credit tables", async () => {
    const dir = temporaryFolder();
    const { url, db } = prepare(dir);
    try {
      const { file } = await createBackup({ url, destination: path.join(dir, "bk") });
      assert.equal((await verifyBackup({ url, file })).ok, true);

      truncateSync(file, Math.floor(statSync(file).size / 2));
      const truncated = await verifyBackup({ url, file });
      assert.equal(truncated.ok, false);
      assert.ok(truncated.problems.length > 0);

      const other = path.join(dir, "outro.db");
      const o = new Database(other);
      o.exec(`CREATE TABLE saldos_credito (account_id TEXT PRIMARY KEY, saldo INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE movimentos_credito (id INTEGER PRIMARY KEY, account_id TEXT NOT NULL, creditos INTEGER NOT NULL, obs TEXT);
        INSERT INTO saldos_credito VALUES ('a', 1), ('b', 2);`);
      o.close();
      const wrong = await verifyBackup({ url, file: other });
      assert.equal(wrong.ok, false);
      assert.match(wrong.problems.join("\n"), /saldos_credito: the backup has 2 rows and the live database 1/);
      assert.match(wrong.problems.join("\n"), /recargas_credito: missing from the backup/);

      assert.equal((await verifyBackup({ url, file: path.join(dir, "nao-existe.db") })).ok, false);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("with Postgres exits with a clear error and creates nothing", async () => {
    const dir = temporaryFolder();
    try {
      const destination = path.join(dir, "bk");
      await assert.rejects(createBackup({ url: "postgresql://u:s@host:5432/db", destination }), /only handles SQLite.*Nothing was done/);
      await assert.rejects(verifyBackup({ url: "postgres://u:s@host/db", file: path.join(dir, "x.db") }), /Postgres/);
      assert.equal(existsSync(destination), false);
      assert.throws(() => sqliteDatabaseFile("mysql://x"), /Unrecognized/);
      assert.equal(sqliteDatabaseFile("file:/app/dados/openmapseo.db?connection_limit=1"), "/app/dados/openmapseo.db");
      await assert.rejects(createBackup({ url: `file:${path.join(dir, "sumiu.db")}`, destination }), /not found/);
      assert.equal(existsSync(destination), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const state = (file: string) => {
    const b = new Database(file, { readonly: true });
    try {
      const balance = (b.prepare("SELECT saldo FROM saldos_credito WHERE account_id = 'c1'").get() as { saldo: number }).saldo;
      const sum = (b.prepare("SELECT SUM(creditos) AS soma FROM movimentos_credito").get() as { soma: number }).soma;
      return { integrity: b.pragma("integrity_check", { simple: true }), balance: balance, sum };
    } finally {
      b.close();
    }
  };

  it("restoring brings the database back to the backup balance, intact, and keeps the previous database", async () => {
    const dir = temporaryFolder();
    const { url, file: live, db, move } = prepare(dir);
    try {
      const { file } = await createBackup({ url, destination: path.join(dir, "bk") });
      for (let i = 0; i < 25; i += 1) move(2);
      assert.equal(existsSync(`${live}-wal`), true, "o banco do teste está em WAL, com o app aberto");

      await assert.rejects(restoreBackup({ url, file }), /--app-stopped.*Nothing was done/);
      db.exec("BEGIN IMMEDIATE");
      await assert.rejects(restoreBackup({ url, file, appStopped: true }), /in use.*Nothing was done/);
      db.exec("COMMIT");
      db.close();
      assert.deepEqual(state(live), { integrity: "ok", balance: 350, sum: 350 });
      assert.deepEqual(readdirSync(dir).filter((n) => n.includes("restaura")), []);

      const r = await restoreBackup({ url, file, appStopped: true, now: new Date("2026-12-08T10:00:00Z") });
      assert.equal(r.database, live);
      assert.equal(r.keptAt, `${live}.before-restore-20261208-100000`);
      assert.deepEqual(state(live), { integrity: "ok", balance: 300, sum: 300 });
      assert.deepEqual(state(r.keptAt ?? ""), { integrity: "ok", balance: 350, sum: 350 });
      assert.deepEqual(readdirSync(dir).filter((n) => n.startsWith("vivo.db")).sort(), ["vivo.db", "vivo.db.before-restore-20261208-100000"]);
      assert.equal(existsSync(file), true);
      const after = new Database(live);
      after.prepare("UPDATE saldos_credito SET saldo = saldo WHERE account_id = 'c1'").run();
      after.close();

      const back = await restoreBackup({ url, file: r.keptAt ?? "", appStopped: true, now: new Date("2026-12-08T10:05:00Z") });
      assert.deepEqual(state(live), { integrity: "ok", balance: 350, sum: 350 });
      assert.deepEqual(state(back.keptAt ?? ""), { integrity: "ok", balance: 300, sum: 300 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a truncated backup replaces nothing, and Postgres exits with an error", async () => {
    const dir = temporaryFolder();
    const { url, file: live, db, move } = prepare(dir);
    try {
      const { file } = await createBackup({ url, destination: path.join(dir, "bk") });
      move(50);
      db.close();
      truncateSync(file, Math.floor(statSync(file).size / 2));
      const before = readdirSync(dir).sort();

      await assert.rejects(restoreBackup({ url, file, appStopped: true }), /Backup rejected.*Nothing was done/);
      await assert.rejects(restoreBackup({ url, file: path.join(dir, "nao-existe.db"), appStopped: true }), /Backup rejected/);
      await assert.rejects(restoreBackup({ url, file: live, appStopped: true }), /database itself/);
      await assert.rejects(restoreBackup({ url: "postgresql://u:s@host:5432/db", file, appStopped: true }), /only handles SQLite.*Nothing was done/);

      assert.deepEqual(readdirSync(dir).sort(), before);
      assert.deepEqual(state(live), { integrity: "ok", balance: 350, sum: 350 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
