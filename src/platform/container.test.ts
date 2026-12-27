import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const ENTRYPOINT = path.resolve("docker/entrypoint.sh");
const SWITCHES_USER = 'echo "setpriv $*" >> "$LOG"\nwhile [ "${1#--}" != "$1" ]; do shift; done\nexec "$@"';

function start(tools: { id: string; setpriv: string }) {
  const folder = mkdtempSync(path.join(tmpdir(), "entrypoint-"));
  const log = path.join(folder, "log");
  writeFileSync(log, "");
  const commands = { id: `echo ${tools.id}`, setpriv: tools.setpriv, find: 'echo "find $*" >> "$LOG"' };
  for (const [name, body] of Object.entries(commands)) {
    writeFileSync(path.join(folder, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(folder, name), 0o755);
  }
  const output = execFileSync("sh", ["-c", 'exec sh "$@" 2>&1', "sh", ENTRYPOINT, "sh", "-c", 'echo "started $1 with HOME=$HOME"', "sh", "two words"], {
    cwd: folder,
    encoding: "utf8",
    env: { NODE_ENV: "production", PATH: `${folder}:${process.env.PATH}`, LOG: log, HOME: "/root" },
  });
  return { output, calls: readFileSync(log, "utf8"), madeData: existsSync(path.join(folder, "dados")) };
}

describe("the container start", { skip: process.platform === "win32" }, () => {
  it("is the entry point of the image", () => {
    const image = readFileSync("Dockerfile", "utf8").split(/^FROM /m).at(-1) ?? "";
    assert.match(image, /^ENTRYPOINT \["sh", "\/srv\/docker\/entrypoint\.sh"\]$/m);
    assert.match(image, /^WORKDIR \/srv$/m);
  });

  it("gives the data folder to the app user and then starts the command as that user, without capabilities", () => {
    const { output, calls, madeData } = start({ id: "0", setpriv: SWITCHES_USER });
    assert.equal(output, "started two words with HOME=/home/node\n");
    assert.ok(madeData);
    assert.match(calls, /^find dados\/ .*-exec chown -h node:node/m);
    assert.match(calls, /setpriv --reuid=node --regid=node --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs sh -c echo/);
  });

  it("starts the command as root and says why when the app user cannot take over", () => {
    const { output } = start({ id: "0", setpriv: "exit 1" });
    assert.match(output, /^The app keeps running as root, because its own user \(1000:1000\) cannot use: the change of user/);
    assert.match(output, /started two words with HOME=\/root\n$/);
  });

  it("changes nothing when compose already set another user", () => {
    const { output, calls, madeData } = start({ id: "1234", setpriv: "exit 1" });
    assert.equal(output, "started two words with HOME=/root\n");
    assert.equal(calls, "");
    assert.equal(madeData, false);
  });
});
