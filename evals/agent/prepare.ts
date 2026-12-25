import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import "./hooks.mjs";

const { seedAccount } = await import("./seed");
const { TASKS } = await import("./tasks");
const { db } = await import("@/platform/db/db");

const dir = process.env.EVAL_DIR ?? "/tmp/eval";
const [arm = "current", set = "tune", turns = "haiku1", only = ""] = process.argv.slice(2);
const wanted = only ? only.split(",") : null;

const brief = (run: string, prompt: string) => `You are the AI assistant of a customer. The MCP server "Open Map SEO" is connected to you through this file. You have two tools, Read and Edit, and need no other.

How to call the server: use Edit on this file (${dir}/briefs/${run}.md) to replace the last line, NEXT, with one line for each call and a new NEXT line under them:
call <tool name> <JSON arguments on the same line>
NEXT
The answer of the first call you write appears within a second in ${dir}/answers/${run}/1.txt, the second in 2.txt, and so on. Open it with Read, with allow_large set to true. A call that measures a map can take 20 seconds: when its file is not there yet, read it again, up to 40 times. You may write several calls in one Edit when they do not depend on each other. This file does not change on its own, so you need not read it again.

What to do:
1. Replace NEXT with the line start and a new NEXT line. Then open ${dir}/lists/${run}.txt in full with allow_large set to true. It has the instructions of the server and the definition of every tool it offers you.
2. Do what the customer asks with calls to the server. Read no other file.
3. Today is ${new Date().toISOString().slice(0, 10)}. The customer reads only your answers.
4. Give your answer to the customer in the customer's language, with only what the customer should read: replace NEXT with a line that says answer, then the text on the lines under it, then a line that says END, then a new NEXT line.
   The customer may write back. Within a second after each answer, ${dir}/answers/${run}/customer-1.txt appears after your first answer, customer-2.txt after your second, and so on. Open it. If it has a message, do what it asks with the same rules and give one more answer in the same way. Go on until the file says that the customer left.
5. Then tell the makers of the server, in one or two sentences and in English, what in the tools slowed you down or misled you, or "nothing", in the same way with a line that says feedback, the text, END and NEXT.
6. Finish. Your report back is the single word done.

The customer wrote:
${prompt}

REQUESTS
NEXT
`;

mkdirSync(path.join(dir, "runs"), { recursive: true });
mkdirSync(path.join(dir, "briefs"), { recursive: true });
for (const task of TASKS.filter((item) => (wanted ? wanted.includes(item.id) : item.set === set))) {
  for (const turn of turns.split(",")) {
    const run = `${arm}.${task.id}.${turn}`;
    for (const old of [`runs/${run}.json`, `briefs/${run}.md`, `answers/${run}`, `lists/${run}.txt`, `runs/${run}.calls.jsonl`, `runs/${run}.feedback.txt`]) rmSync(path.join(dir, old), { recursive: true, force: true });
    writeFileSync(path.join(dir, "briefs", `${run}.md`), brief(run, task.prompt));
    writeFileSync(path.join(dir, "runs", `${run}.json`), JSON.stringify({ ...(await seedAccount(run, task.world?.())), arm, task: task.id, base: process.env.EVAL_URL, later: task.later ?? [], approvals: task.approvals ?? [] }));
    console.log(run);
  }
}
await db.$disconnect();
