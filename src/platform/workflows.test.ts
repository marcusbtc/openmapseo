import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const FOLDER = ".github/workflows";
const PINNED = /^ *- name: (\S+) v\d+\.\d+\.\d+\n *uses: \1@[0-9a-f]{40}$/gm;

describe("GitHub workflows", () => {
  it("pin each action to a full commit, with its version in the name of the step", () => {
    for (const file of readdirSync(FOLDER)) {
      const others = readFileSync(`${FOLDER}/${file}`, "utf8").replace(PINNED, "");
      assert.deepEqual(others.match(/^.*\buses:.*$/gm) ?? [], [], file);
    }
  });
});
