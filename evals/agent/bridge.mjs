import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.env.EVAL_DIR ?? "/tmp/eval";
const base = process.env.EVAL_URL ?? "http://localhost:3000";
const POLL_MS = 60;
const folder = (name) => path.join(dir, name);
for (const name of ["briefs", "runs", "lists", "answers"]) mkdirSync(folder(name), { recursive: true });

const sessions = new Map();

async function ask({ arm, key }, method, params) {
  const address = `${base}/api/account/mcp${arm === "current" ? "" : `?tools=${arm}`}`;
  const response = await fetch(address, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return response.json();
}

export async function saveList(session) {
  const [start, list] = [await ask(session, "initialize", { protocolVersion: "2025-11-25", capabilities: {} }), await ask(session, "tools/list")];
  const tools = list.result.tools.map(({ name, description, inputSchema }) => JSON.stringify({ name, description, inputSchema }));
  writeFileSync(path.join(folder("lists"), `${session.arm}.txt`), [`SERVER INSTRUCTIONS: ${start.result.instructions}`, ...tools].join("\n"));
}

function log(session, entry) {
  appendFileSync(path.join(folder("runs"), `${session.run}.calls.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

function save(session, number, text) {
  const target = path.join(folder("answers"), session.run);
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, `${number}.txt`), text);
}

async function call(session, number, line) {
  const [, tool, input] = /^call\s+(\S+)\s*(.*)$/.exec(line);
  let args;
  try {
    args = input ? JSON.parse(input) : {};
  } catch (error) {
    return save(session, number, `The arguments are not valid JSON on one line: ${error.message}`);
  }
  const started = performance.now();
  const answer = await ask(session, "tools/call", { name: tool, arguments: args });
  const text = answer.result?.content?.[0]?.text ?? JSON.stringify(answer.error);
  const isError = Boolean(answer.error || answer.result?.isError);
  save(session, number, isError ? `ERROR ${text}` : text);
  log(session, { tool, args, ms: Math.round(performance.now() - started), chars: text.length, isError, text });
}

async function readRequests(session) {
  const lines = readFileSync(session.file, "utf8").split("\nREQUESTS\n")[1]?.split("\n") ?? [];
  const rewritten = session.done.findIndex((text, at) => lines[at] !== text);
  if (rewritten >= 0) session.line = rewritten;
  while (session.line < lines.length) {
    const line = lines[session.line].trim();
    if (line === "NEXT" && lines.slice(session.line + 1).every((text) => !text.trim())) return;
    const block = /^(answer|feedback)\b/.exec(line)?.[1];
    const end = block ? lines.findIndex((text, at) => at > session.line && text.trim() === "END") : session.line;
    if (end < 0) return;
    if (block) {
      writeFileSync(path.join(folder("runs"), `${session.run}.${block}.txt`), [line.slice(block.length).trim(), ...lines.slice(session.line + 1, end)].join("\n").trim());
      if (block === "answer") log(session, { tool: "answer" });
    } else if (line === "start") log(session, { tool: "start" });
    else if (line.startsWith("call ")) await call(session, (session.calls += 1), line);
    session.line = end + 1;
    session.done = lines.slice(0, session.line);
  }
}

async function look() {
  for (const name of readdirSync(folder("briefs"))) {
    const run = name.replace(/\.md$/, "");
    const file = path.join(folder("briefs"), name);
    const settings = path.join(folder("runs"), `${run}.json`);
    if (!existsSync(settings)) continue;
    if (!sessions.has(run) && existsSync(path.join(folder("runs"), `${run}.calls.jsonl`))) continue;
    const session = sessions.get(run) ?? { ...JSON.parse(readFileSync(settings, "utf8")), file, line: 0, done: [], calls: 0, seen: 0, busy: false };
    sessions.set(run, session);
    const changed = statSync(file).mtimeMs;
    if (session.busy || changed === session.seen) continue;
    session.busy = true;
    readRequests(session).then(() => { session.seen = changed; }).catch((error) => console.error(run, error)).finally(() => { session.busy = false; });
  }
}

if (process.argv[2] === "list") await saveList(JSON.parse(readFileSync(path.join(folder("runs"), `${process.argv[3]}.json`), "utf8")));
else setInterval(() => look().catch(console.error), POLL_MS);
