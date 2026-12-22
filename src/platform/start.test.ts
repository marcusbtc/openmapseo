import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { setTimeout as wait } from "node:timers/promises";

const ROOT = process.cwd();
const FAKE_SERVER = (name: string, port: string) => `
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(`${name}.pids`)}, process.pid + "\\n");
require("node:http").createServer((_, response) => response.end("ok")).listen(${port}, "127.0.0.1");
`;

let folder = "";
let script: ChildProcess | null = null;

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function pids(name: string): number[] {
  try {
    return readFileSync(path.join(folder, `${name}.pids`), "utf8").trim().split("\n").map(Number);
  } catch {
    return [];
  }
}

async function until(ready: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 20_000;
  while (!(await ready())) {
    if (Date.now() > deadline) throw new Error("timed out");
    await wait(25);
  }
}

function answers(port: number): Promise<boolean> {
  return fetch(`http://127.0.0.1:${port}`).then((response) => response.ok, () => false);
}

function put(file: string, content: string) {
  mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  writeFileSync(path.join(folder, file), content);
}

async function start() {
  folder = mkdtempSync(path.join(tmpdir(), "start-"));
  put("package.json", "{}");
  put("site/dist/server/entry.mjs", `import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\n${FAKE_SERVER("site", "process.env.PORT")}`);
  put("node_modules/next/dist/bin/next", FAKE_SERVER("next", "process.env.NEXT_TEST_PORT"));
  mkdirSync(path.join(folder, "scripts"));
  writeFileSync(path.join(folder, "scripts/start.mjs"), readFileSync(path.join(ROOT, "scripts/start.mjs")));
  symlinkSync(path.join(ROOT, "node_modules/@next"), path.join(folder, "node_modules/@next"));
  const sitePort = await freePort();
  const nextPort = await freePort();
  script = spawn(process.execPath, ["scripts/start.mjs"], {
    cwd: folder,
    env: { ...process.env, SITE_PORT: String(sitePort), NEXT_TEST_PORT: String(nextPort) },
    stdio: "ignore",
  });
  await until(() => answers(nextPort));
  return { script, sitePort, nextPort };
}

describe("start script", () => {
  afterEach(async () => {
    if (script && script.exitCode === null && script.signalCode === null) {
      script.kill("SIGTERM");
      await once(script, "exit");
    }
    rmSync(folder, { recursive: true, force: true });
  });

  it("starts only the site again when the site dies and keeps the app running", async () => {
    const running = await start();
    for (const round of [1, 2]) {
      process.kill(pids("site")[round - 1], "SIGKILL");
      await until(() => pids("site").length === round + 1);
      assert.equal(await answers(running.nextPort), true);
      await until(() => answers(running.sitePort));
    }
    assert.equal(pids("next").length, 1);
    assert.equal(running.script.exitCode, null);
  });

  it("stops the site and exits when the app dies, so the container restarts", async () => {
    const running = await start();
    const exited = once(running.script, "exit");
    process.kill(pids("next")[0], "SIGKILL");
    const [code] = await exited;
    assert.equal(code, 1);
    assert.equal(await answers(running.sitePort), false);
  });

  it("stops both and exits cleanly when the container is told to stop", async () => {
    const running = await start();
    const exited = once(running.script, "exit");
    running.script.kill("SIGTERM");
    const [code] = await exited;
    assert.equal(code, 0);
    assert.equal(await answers(running.sitePort), false);
    assert.equal(await answers(running.nextPort), false);
  });
});
