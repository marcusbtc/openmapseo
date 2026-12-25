import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import "./hooks.mjs";

import { outsideLog, type Call } from "./checks";

const { TASKS } = await import("./tasks");
const { db } = await import("@/platform/db/db");

const dir = process.env.EVAL_DIR ?? "/tmp/eval";
const [arm = "current"] = process.argv.slice(2);
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const outside = outsideLog(path.join(dir, "outside.jsonl"));
const listChars = read(path.join(dir, "lists", `${arm}.txt`)).length;

type Row = { run: string; task: string; ok: boolean; failures: string[]; seconds: number; calls: number; errors: number; answerChars: number; toolChars: number; slowestMs: number; tools: string };

async function gradeRun(file: string): Promise<Row | null> {
  const session = JSON.parse(readFileSync(file, "utf8"));
  const stem = file.replace(/\.json$/, "");
  const task = TASKS.find((item) => item.id === session.task)!;
  const log = read(`${stem}.calls.jsonl`).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Call);
  const answer = read(`${stem}.answer.txt`);
  const calls = log.filter((item) => item.args);
  const end = log.find((item) => item.tool === "answer");
  if (!answer || !end) return null;
  const failures = await task.check({ answer, calls, db, accountId: session.accountId, profiles: session.profiles, outside });
  return {
    run: session.run, task: task.id, ok: failures.length === 0, failures, seconds: Math.round((Date.parse(end.at) - Date.parse(log[0]!.at)) / 1000), calls: calls.length, errors: calls.filter((item) => item.isError).length,
    answerChars: answer.length, toolChars: calls.reduce((sum, item) => sum + item.chars, 0), slowestMs: Math.max(0, ...calls.map((item) => item.ms)), tools: calls.map((item) => `${item.tool}${item.isError ? "!" : ""}`).join(" "),
  };
}

const files = readdirSync(path.join(dir, "runs")).filter((name) => name.startsWith(`${arm}.`) && name.endsWith(".json")).map((name) => path.join(dir, "runs", name));
const rows = (await Promise.all(files.map(gradeRun))).filter((row) => row !== null);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
writeFileSync(path.join(dir, `grades.${arm}.json`), JSON.stringify({ arm, listChars, rows }, null, 1));
for (const row of rows) console.log(`${row.ok ? "ok  " : "FAIL"} ${row.run.padEnd(34)} ${String(row.seconds).padStart(4)}s ${String(row.calls).padStart(3)} calls ${row.errors} err ${String(row.toolChars).padStart(7)} chars  ${row.tools}${row.ok ? "" : `\n       ${row.failures.join(" ")}`}`);
console.log(`${arm}: ${rows.filter((row) => row.ok).length}/${rows.length} right, ${files.length - rows.length} without an answer, median ${middle(rows.map((row) => row.seconds))}s, ${middle(rows.map((row) => row.calls))} calls, ${rows.reduce((sum, row) => sum + row.errors, 0)} errors, list ${listChars} chars, median tool answers ${middle(rows.map((row) => row.toolChars))} chars`);
await db.$disconnect();
