import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import "@/features/businesses/page-test/setup";

import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { HTML_KB, overBudget, type Measured } from "./budget";

const SESSION = "speed-budget-session-0123456789ab";
const AUTH_SECRET = "speed-budget-auth-secret-0123456789abcdef";
const VISITS = 7;
const START_LIMIT_MS = 30_000;

const root = process.cwd();
const files = mkdtempSync(path.join(tmpdir(), "speed-budget-"));
process.chdir(files);
process.env.APP_SECRET = "s".repeat(40);

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

function open(url: string): Promise<{ status: number; bytes: number }> {
  const signature = createHmac("sha256", AUTH_SECRET).update(SESSION).digest("base64");
  const cookie = `openmapseo.session_token=${encodeURIComponent(`${SESSION}.${signature}`)}`;
  return new Promise((resolve, reject) => {
    http
      .get(url, { headers: { cookie } }, (response) => {
        let bytes = 0;
        response.on("data", (chunk: Buffer) => (bytes += chunk.length));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, bytes }));
      })
      .on("error", reject);
  });
}

async function ready(address: string): Promise<void> {
  const deadline = Date.now() + START_LIMIT_MS;
  while (Date.now() < deadline) {
    const answer = await open(`${address}/api/health`).catch(() => null);
    if (answer?.status === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("The built app did not start. Run `npx next build` first.");
}

async function measure(address: string, screen: string, business: string): Promise<Measured> {
  const url = `${address}${screen}?business=${business}`;
  let { status, bytes } = await open(url);
  const times: number[] = [];
  for (let visit = 0; visit < VISITS; visit += 1) {
    const start = performance.now();
    ({ status, bytes } = await open(url));
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return { screen, status, kb: bytes / 1024, ms: times[Math.floor(VISITS / 2)]! };
}

const { sampleAccount } = await import("./sample-account");
const { business } = await sampleAccount(SESSION);
const port = await freePort();
const address = `http://localhost:${port}`;
const app = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
  cwd: root,
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, NODE_ENV: "production", APP_URL: address, BETTER_AUTH_SECRET: AUTH_SECRET },
});
try {
  await ready(address);
  const measured: Measured[] = [];
  for (const screen of Object.keys(HTML_KB)) measured.push(await measure(address, screen, business));
  console.table(measured.map(({ screen, status, kb, ms }) => ({ screen, status, "HTML KB": Math.round(kb), "limit KB": HTML_KB[screen], "server ms": Math.round(ms) })));
  const problems = measured.flatMap(overBudget);
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length ? 1 : 0;
} finally {
  app.kill();
  await once(app, "exit");
  process.chdir(root);
  rmSync(files, { recursive: true, force: true });
  removeTestDatabase();
}
process.exit();
