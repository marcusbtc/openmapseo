import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const run = promisify(execFile);

function body(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => resolve(text));
  });
}

describe("deploy step failure report", () => {
  it("sends one event tagged with the step to the DSN and exits 0 so the caller decides the exit code", async () => {
    const received: Array<{ url: string; text: string }> = [];
    const server = createServer(async (request, response) => {
      received.push({ url: request.url ?? "", text: await body(request) });
      response.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const env = { ...process.env, SENTRY_DSN: `http://k@127.0.0.1:${port}/7`, NODE_OPTIONS: "" };
      await run(process.execPath, [path.join(root, "scripts/report-failure.mjs"), "prepare", "schema push failed"], { cwd: root, env });
      assert.equal(received.length, 1);
      assert.equal(received[0]!.url, "/api/7/envelope/");
      const event = JSON.parse(received[0]!.text.split("\n")[2]!);
      assert.deepEqual(event.tags, { origem: "deploy", job: "prepare" });
      assert.equal(event.exception.values[0].value, "schema push failed");
    } finally {
      server.close();
    }
  });
});
