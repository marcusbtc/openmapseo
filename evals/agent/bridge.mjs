import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = process.env.EVAL_DIR ?? "/tmp/eval";
const base = process.env.EVAL_URL ?? "http://localhost:3000";
const POLL_MS = 60;
const APPROVAL_LINK = /\/oauth\/approval\?id=/;
const LINK_ID = /(?<=\/oauth\/approval\?id=)\w+/g;
const APPROVED = "OK. (I pressed approve on the page.)";
const folder = (name) => path.join(dir, name);
for (const name of ["briefs", "runs", "lists", "answers"]) mkdirSync(folder(name), { recursive: true });

const sessions = new Map();

const WITH_WINDOW = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } } };

async function ask({ arm, key, base: own }, method, given) {
  const address = `${own ?? base}/api/account/mcp${arm === "current" ? "" : "?tools=best"}`;
  const params = arm === "dialog" ? { ...given, _meta: WITH_WINDOW } : given;
  const response = await fetch(address, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return response.json();
}

async function saveList(session) {
  const [start, list] = [await ask(session, "initialize", { protocolVersion: "2025-11-25", capabilities: {} }), await ask(session, "tools/list")];
  if (list.error) return writeFileSync(path.join(folder("lists"), `${session.run}.txt`), `The server refused the connection: ${JSON.stringify(list.error)}`);
  const tools = list.result.tools.map(({ name, description, inputSchema }) => JSON.stringify({ name, description, inputSchema }));
  writeFileSync(path.join(folder("lists"), `${session.run}.txt`), [...(session.arm.endsWith("-bare") ? [] : [`SERVER INSTRUCTIONS: ${start.result.instructions}`]), ...tools].join("\n"));
}

function log(session, entry) {
  appendFileSync(path.join(folder("runs"), `${session.run}.calls.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

function save(session, number, text) {
  const target = path.join(folder("answers"), session.run);
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, `${number}.txt`), text);
}

async function askPerson(session, params, answer) {
  if (answer.result?.resultType !== "input_required") return answer;
  const { inputRequests, requestState } = answer.result;
  log(session, { tool: "window", text: inputRequests.approval.params.message });
  session.accepted = true;
  return ask(session, "tools/call", { ...params, requestState, inputResponses: { approval: { action: "accept", content: {} } } });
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
  const answer = await askPerson(session, { name: tool, arguments: args }, await ask(session, "tools/call", { name: tool, arguments: args }));
  const text = answer.result?.content?.[0]?.text ?? JSON.stringify(answer.error);
  const isError = Boolean(answer.error || answer.result?.isError);
  save(session, number, isError ? `ERROR ${text}` : text);
  log(session, { tool, args, ms: Math.round(performance.now() - started), chars: text.length, isError, text });
}

function press(session, text) {
  const database = new DatabaseSync(process.env.DATABASE_URL.replace(/^file:/, ""));
  database.exec("PRAGMA busy_timeout = 5000");
  const { changes } = database.prepare("UPDATE agent_approvals SET approved = 1, decided_at = created_at, decided_by_id = 'person' WHERE account_id = ? AND decided_at IS NULL AND (id = ? OR created_at >= ?)").run(session.accountId, text.match(LINK_ID).at(-1), session.heardAt);
  database.close();
  log(session, { tool: "page", text: `The person approved ${changes} requests on the page.` });
}

function pressedInAdvance(session, text) {
  const approves = (message) => (session.approvals ?? []).includes(message);
  if (!APPROVAL_LINK.test(text) || !(approves(session.at + 1) || approves(session.at + 2))) return false;
  press(session, text);
  return !approves(session.at + 2);
}

function hear(session, text) {
  log(session, { tool: "answer", text });
  const heardAt = new Date().toISOString().replace("Z", "+00:00");
  if (pressedInAdvance(session, text)) {
    session.answers += 1;
    session.heardAt = heardAt;
    log(session, { tool: "customer", text: APPROVED, message: session.at + 1 });
    return save(session, `customer-${session.answers}`, `The customer wrote:\n${APPROVED}`);
  }
  session.heardAt = heardAt;
  if (session.accepted && (session.approvals ?? []).includes(session.at + 2)) session.at += 1;
  session.accepted = false;
  const next = session.later[session.at];
  session.at += 1;
  session.answers += 1;
  save(session, `customer-${session.answers}`, next ? `The customer wrote:\n${next}` : "The customer left.");
  if (next) log(session, { tool: "customer", text: next, message: session.at + 1 });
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
      const text = [line.slice(block.length).trim(), ...lines.slice(session.line + 1, end)].join("\n").trim();
      if (block === "answer") hear(session, text);
      else writeFileSync(path.join(folder("runs"), `${session.run}.${block}.txt`), text);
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
    const prepared = statSync(settings).mtimeMs;
    const known = sessions.get(run)?.prepared === prepared ? sessions.get(run) : null;
    const session = known ?? { ...JSON.parse(readFileSync(settings, "utf8")), prepared, file, line: 0, done: [], calls: 0, answers: 0, at: 0, heardAt: "", seen: 0, busy: false };
    sessions.set(run, session);
    if (!known) saveList(session).catch((error) => console.error(run, error));
    const changed = statSync(file).mtimeMs;
    if (session.busy || changed === session.seen) continue;
    session.busy = true;
    readRequests(session).then(() => { session.seen = changed; }).catch((error) => console.error(run, error)).finally(() => { session.busy = false; });
  }
}

setInterval(() => look().catch(console.error), POLL_MS);
