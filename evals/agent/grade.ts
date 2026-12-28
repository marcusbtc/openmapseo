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

type Row = { run: string; task: string; ok: boolean; failures: string[]; seconds: number; calls: number; errors: number; answers: number; windows: number; listChars: number; answerChars: number; toolChars: number; slowestMs: number; tools: string };

async function gradeRun(file: string): Promise<Row | null> {
  const session = JSON.parse(readFileSync(file, "utf8"));
  const stem = file.replace(/\.json$/, "");
  const task = TASKS.find((item) => item.id === session.task)!;
  const log = read(`${stem}.calls.jsonl`).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Call);
  const answers = log.flatMap((item) => (item.tool === "answer" ? [item.text] : []));
  const answer = answers.at(-1);
  const calls = log.filter((item) => item.args);
  const end = log.findLast((item) => item.tool === "answer");
  const customer = log.filter((item) => item.tool === "customer") as Array<Call & { message?: number }>;
  if (!answer || !end || answers.length <= customer.length) return null;
  const heard = [{ at: session.seededAt, message: 1 }, ...customer.map((item, at) => ({ at: item.at, message: item.message ?? at + 2 }))];
  const windows = log.filter((item) => item.tool === "window").map((item) => item.at);
  const failures = await task.check({ answer, answers: byMessage(log), heard, windows, calls, db, accountId: session.accountId, profiles: session.profiles, seededAt: session.seededAt, outside });
  return {
    run: session.run, task: task.id, ok: failures.length === 0, failures, seconds: Math.round((Date.parse(end.at) - Date.parse(log[0]!.at)) / 1000), calls: calls.length, errors: calls.filter((item) => item.isError).length,
    answers: answers.length, windows: windows.length, listChars: read(path.join(dir, "lists", `${session.run}.txt`)).length, answerChars: answers.join("").length, toolChars: calls.reduce((sum, item) => sum + item.chars, 0), slowestMs: Math.max(0, ...calls.map((item) => item.ms)), tools: calls.map((item) => `${item.tool}${item.isError ? "!" : ""}`).join(" "),
  };
}

function byMessage(log: Call[]): string[] {
  const answers: string[] = [];
  let message = 1;
  for (const item of log as Array<Call & { message?: number }>) {
    if (item.tool === "customer") message = item.message ?? message + 1;
    if (item.tool === "answer") answers[message - 1] = [answers[message - 1], item.text].filter(Boolean).join("\n");
  }
  return Array.from(answers, (text) => text ?? "");
}

const here = (file: string) => (JSON.parse(readFileSync(file, "utf8")) as { base?: string }).base === process.env.EVAL_URL;
const files = readdirSync(path.join(dir, "runs")).filter((name) => name.startsWith(`${arm}.`) && name.endsWith(".json")).map((name) => path.join(dir, "runs", name)).filter(here);
const rows = (await Promise.all(files.map(gradeRun))).filter((row) => row !== null);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
writeFileSync(process.env.EVAL_GRADES ?? path.join(dir, `grades.${arm}.json`), JSON.stringify({ arm, rows }, null, 1));
for (const row of rows) console.log(`${row.ok ? "ok  " : "FAIL"} ${row.run.padEnd(34)} ${String(row.seconds).padStart(4)}s ${String(row.calls).padStart(3)} calls ${row.errors} err ${String(row.toolChars).padStart(7)} chars  ${row.tools}${row.ok ? "" : `\n       ${row.failures.join(" ")}`}`);
console.log(`${arm}: ${rows.filter((row) => row.ok).length}/${rows.length} right, ${files.length - rows.length} without an answer, median ${middle(rows.map((row) => row.seconds))}s, ${middle(rows.map((row) => row.calls))} calls, ${rows.reduce((sum, row) => sum + row.errors, 0)} errors, list ${middle(rows.map((row) => row.listChars))} chars, median tool answers ${middle(rows.map((row) => row.toolChars))} chars`);
await db.$disconnect();
