import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { parseEnv } from "node:util";

import { envValues, withEnvValues } from "../../scripts/env-file.mjs";

const { processEnv } = createRequire(import.meta.url)("@next/env") as typeof import("@next/env");

function readByTheApp(text: string): Record<string, string | undefined> {
  const environment = process.env;
  const file = { path: ".env", contents: text, env: {} };
  process.env = { NODE_ENV: "test" };
  try {
    processEnv([file], "/", { info: () => undefined, error: (...details) => assert.fail(details.join(" ")) }, true);
  } finally {
    process.env = environment;
  }
  return { ...file.env };
}

const FILES = {
  "three kinds of quotes": `A="one"\nB='two'\nC=\`three\`\nD=four\n`,
  "export, spaces, notes and colons": `  export A = "one"   # note\nexport B=two# note\nC: three\n`,
  "escaped quotes and line breaks": `A="one\\"two"\nB='one\\'two'\nC="one\\ntwo\\rthree"\nD='one\\ntwo'\n`,
  "empty values": `A=\nB=""\nC=" "\nD=   # note\nE=five\n`,
  "a name on two lines": `A=one\nA=two\nB=one\nB=\n`,
  "a value on many lines": `A="one\ntwo"\nB='three\n\nB=four'\nC=five\n`,
  "a quote that never closes": `A="open\nB="two"\nC='open\nD=four\n`,
  "text after a closed quote": `A="one" two\nB="one"#two\nC=it's\nD="one'\n`,
  "lines that are not settings": `a.b-c=one\nlower_case=two\nnot a setting\nset A=three\n# B=four\n"C"="five"\n`,
  "line endings and the first mark of Windows": `\uFEFFA=one\r\nB="two\r\nthree"\r\n\r\nC=four`,
};

const VALUES = [
  "https://seo.example.com:3000/path?a=b&c=%24d#e",
  "postgresql://postgres.ref:p#ss@db.example.com:5432/postgres?sslmode=require",
  `postgresql://user:one"two@db.example.com/app`,
  `postgresql://user:one"two'three@db.example.com/app`,
  "file:C:\\new\\results.db",
  "file:/data/my app.db",
  "two words # and a sign",
];

describe("a .env file read by the setup", () => {
  for (const [name, text] of Object.entries(FILES)) {
    it(`has the values that the app reads, with ${name}`, () => assert.deepEqual(envValues(text), readByTheApp(text)));
  }

  for (const value of VALUES) {
    it(`gives ${value} back to the app and to its scripts`, () => {
      for (const text of ["", "A=1\nNAME=old # note\nB=2\n", "  export NAME = 'old'\r\nA=1", "NAME: old\n", "NAME=# note\n"]) {
        const changed = withEnvValues(text, { NAME: value });
        assert.equal(readByTheApp(changed).NAME, value);
        assert.equal(parseEnv(changed).NAME, value);
        assert.deepEqual({ ...envValues(changed), NAME: "" }, { ...envValues(text), NAME: "" });
      }
    });
  }

  it("refuses a value that the app would read in another way", () => {
    for (const value of ["one$two", "one${two}", "one\\$two", `"one" 'two' \`three\``]) {
      assert.throws(() => withEnvValues("NAME=old\n", { NAME: value }), /NAME/);
    }
  });
});
