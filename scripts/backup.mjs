#!/usr/bin/env node
import { closeSync, copyFileSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { databaseUrl } from "../src/platform/db/database-url.mjs";

export const DEFAULT_KEEP = 14;
export const CREDIT_TABLES = ["saldos_credito", "movimentos_credito", "recargas_credito"];

const BACKUP_NAME = /^backup-\d{8}-\d{6}\.db$/;

export function sqliteDatabaseFile(url) {
  if (/^postgres(ql)?:\/\//i.test(url)) {
    throw new Error("This backup only handles SQLite (DATABASE_URL=file:...). The configured database is Postgres: use pg_dump or your provider's backups. Nothing was done.");
  }
  if (!url.startsWith("file:")) throw new Error("Unrecognized DATABASE_URL: the backup expects file:<path>. Nothing was done.");
  const filePath = url.slice("file:".length).split("?")[0];
  if (!filePath || filePath === ":memory:") throw new Error("DATABASE_URL has no file. Nothing was done.");
  return path.resolve(filePath);
}

export function backupDirectory(databaseFile, env = process.env) {
  return path.resolve(env.BACKUP_DIR?.trim() || path.join(path.dirname(databaseFile), "backups"));
}

export function backupFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  return `backup-${day}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}.db`;
}

export function listBackups(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter((name) => BACKUP_NAME.test(name)).sort().reverse();
}

function assertKeep(keep) {
  if (!Number.isInteger(keep) || keep < 1) throw new Error("BACKUP_KEEP must be a whole number of 1 or more.");
}

export function rotateBackups(directory, keep = DEFAULT_KEEP, justWritten) {
  assertKeep(keep);
  const names = listBackups(directory);
  const others = names.filter((name) => name !== justWritten);
  const deleted = others.slice(keep - (names.length - others.length));
  for (const name of deleted) rmSync(path.join(directory, name));
  return deleted;
}

function removeWithSidecars(file) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(`${file}${suffix}`, { force: true });
}

async function openReadOnly(file) {
  const { default: Database } = await import("better-sqlite3");
  return new Database(file, { readonly: true, fileMustExist: true });
}

async function isIntact(file) {
  const { default: Database } = await import("better-sqlite3");
  try {
    const copy = new Database(file, { fileMustExist: true });
    try {
      copy.pragma("journal_mode = DELETE");
      return copy.pragma("integrity_check", { simple: true }) === "ok";
    } finally {
      copy.close();
    }
  } catch {
    return false;
  }
}

export async function createBackup({ url, destination, keep = DEFAULT_KEEP, now = new Date(), onProgress }) {
  const source = sqliteDatabaseFile(url);
  if (!existsSync(source)) throw new Error(`Database not found at ${source}. Nothing was done.`);
  assertKeep(keep);
  const directory = path.resolve(destination ?? path.join(path.dirname(source), "backups"));
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, backupFileName(now));
  if (existsSync(file)) throw new Error(`${file} already exists. Nothing was done.`);
  const partial = `${file}.partial`;
  removeWithSidecars(partial);
  const database = await openReadOnly(source);
  try {
    await database.backup(partial, onProgress ? { progress: onProgress } : undefined);
  } catch (error) {
    removeWithSidecars(partial);
    throw error;
  } finally {
    database.close();
  }
  if (!(await isIntact(partial))) {
    removeWithSidecars(partial);
    throw new Error("The backup came out corrupted and was discarded. Earlier backups were left as they were.");
  }
  renameSync(partial, file);
  return { file, deleted: rotateBackups(directory, keep, path.basename(file)) };
}

function countRows(database, table) {
  const exists = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  return exists ? database.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get().n : null;
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

export async function verifyBackup({ url, file }) {
  const source = sqliteDatabaseFile(url);
  const problems = [];
  const tables = [];
  let copy;
  let live;
  try {
    copy = await openReadOnly(file);
    const integrity = copy.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") problems.push(`integrity_check: ${integrity}`);
    live = await openReadOnly(source);
    for (const table of CREDIT_TABLES) {
      const liveRows = countRows(live, table);
      if (liveRows === null) continue;
      const backupRows = countRows(copy, table);
      tables.push({ table, backup: backupRows, live: liveRows });
      if (backupRows === null) problems.push(`${table}: missing from the backup`);
      else if (backupRows > liveRows) problems.push(`${table}: the backup has ${backupRows} rows and the live database ${liveRows}; it is not a backup of this database`);
    }
  } catch (error) {
    problems.push(`could not open: ${errorText(error)}`);
  } finally {
    copy?.close();
    live?.close();
  }
  return { ok: problems.length === 0, problems, tables };
}

async function integrityProblems(file) {
  let database;
  try {
    database = await openReadOnly(file);
    const integrity = database.pragma("integrity_check", { simple: true });
    return integrity === "ok" ? [] : [`integrity_check: ${integrity}`];
  } catch (error) {
    return [`could not open: ${errorText(error)}`];
  } finally {
    database?.close();
  }
}

function timestamp(now) {
  return backupFileName(now).slice("backup-".length, -".db".length);
}

async function flushLiveDatabase(file) {
  const { default: Database } = await import("better-sqlite3");
  let current;
  try {
    current = new Database(file, { fileMustExist: true, timeout: 0 });
    current.exec("BEGIN EXCLUSIVE");
    current.exec("COMMIT");
    current.pragma("wal_checkpoint(TRUNCATE)");
    current.pragma("journal_mode = DELETE");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && String(error.code).startsWith("SQLITE_BUSY")) {
      throw new Error("The database is in use (a write is in progress). Stop the app and try again. Nothing was done.");
    }
  } finally {
    current?.close();
  }
}

function copyDurably(from, to) {
  removeWithSidecars(to);
  copyFileSync(from, to);
  const fd = openSync(to, "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export async function restoreBackup({ url, file, appStopped = false, now = new Date() }) {
  const target = sqliteDatabaseFile(url);
  const backup = path.resolve(file);
  if (!appStopped) {
    throw new Error("Stop the app before restoring and confirm with --app-stopped. The command cannot safely tell whether the app has the database open. Nothing was done.");
  }
  if (backup === target) throw new Error("The file to restore is the database itself. Nothing was done.");
  const bad = await integrityProblems(backup);
  if (bad.length > 0) throw new Error(`Backup rejected (${bad.join("; ")}). Nothing was done.`);

  const keptAt = `${target}.before-restore-${timestamp(now)}`;
  const incoming = `${target}.restoring`;
  const hadDatabase = existsSync(target);
  if (hadDatabase && existsSync(keptAt)) throw new Error(`${keptAt} already exists. Nothing was done.`);
  if (hadDatabase) await flushLiveDatabase(target);

  copyDurably(backup, incoming);
  const copyProblems = await integrityProblems(incoming);
  if (copyProblems.length > 0) {
    removeWithSidecars(incoming);
    throw new Error(`The backup copy did not come out intact (${copyProblems.join("; ")}). Nothing was swapped.`);
  }

  if (hadDatabase) {
    try {
      linkSync(target, keptAt);
    } catch {
      renameSync(target, keptAt);
    }
    for (const suffix of ["-wal", "-shm"]) {
      if (existsSync(`${target}${suffix}`)) renameSync(`${target}${suffix}`, `${keptAt}${suffix}`);
    }
  }
  renameSync(incoming, target);
  return { database: target, keptAt: hadDatabase ? keptAt : null };
}

function keepFromEnv() {
  const raw = process.env.BACKUP_KEEP?.trim();
  return raw ? Number(raw) : DEFAULT_KEEP;
}

async function runVerify(url, directory, fileArgument) {
  const file = fileArgument ? path.resolve(fileArgument) : listBackups(directory).map((name) => path.join(directory, name))[0];
  if (!file) throw new Error(`No backup in ${directory}.`);
  const result = await verifyBackup({ url, file });
  console.log(`Backup: ${file}`);
  for (const row of result.tables) {
    const behind = row.backup !== null && row.backup < row.live ? ` (${row.live - row.backup} behind live)` : "";
    console.log(`  ${row.table}: backup ${row.backup ?? "missing"}, live ${row.live}${behind}`);
  }
  if (!result.ok) {
    for (const problem of result.problems) console.error(`  PROBLEM: ${problem}`);
    throw new Error("Backup rejected.");
  }
  console.log("  integrity_check ok. Backup approved.");
}

async function runRestore(url, args) {
  const file = args.find((arg) => !arg.startsWith("--"));
  if (!file) throw new Error("Pass the file: npm run backup:restore -- <file> --app-stopped");
  const appStopped = args.includes("--app-stopped");
  const result = await restoreBackup({ url, file, appStopped });
  console.log(`Database restored: ${result.database}`);
  console.log("  You confirmed with --app-stopped that the app was stopped; the command cannot check that on its own.");
  if (result.keptAt) console.log(`  Previous database kept at: ${result.keptAt}`);
  console.log("  Start the app and run npm run backup:verify.");
}

async function main(argv) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
  process.chdir(root);
  try { process.loadEnvFile(); } catch {}
  const url = databaseUrl();
  const source = sqliteDatabaseFile(url);
  const directory = backupDirectory(source);
  const [command, ...rest] = argv;

  if (command === "verify") return runVerify(url, directory, rest[0]);
  if (command === "restore") return runRestore(url, rest);

  const keep = keepFromEnv();
  const result = await createBackup({ url, destination: directory, keep });
  console.log(`Backup written: ${result.file}`);
  if (result.deleted.length > 0) console.log(`Rotation: deleted ${result.deleted.length} old backup(s), keeping the newest ${keep}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`\n${errorText(error)}\n`);
    process.exit(1);
  });
}
