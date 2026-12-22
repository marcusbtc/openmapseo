import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => path.join("src", file));

test("a value filled in later keeps the name the message gives it", () => {
  const renamed = files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/\b(\w+): "\{(\w+)\}"/g)]
      .filter(([, name, placeholder]) => name !== placeholder)
      .map(([whole]) => `${file} ${whole}`),
  );
  assert.deepEqual(renamed, []);
});
