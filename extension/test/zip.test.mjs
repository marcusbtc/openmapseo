import assert from "node:assert/strict";
import test from "node:test";
import { list, zipStore } from "../script/package.mjs";

test("the zip stores the files uncompressed and without the test suite", () => {
  const inputs = list();
  assert.ok(inputs.some((input) => input.name === "manifest.json"));
  assert.ok(inputs.some((input) => input.name === "content.js"));
  assert.equal(inputs.some((input) => input.name.startsWith("test/")), false);
  assert.equal(inputs.some((input) => input.name.startsWith("sample/")), false);
  const zip = zipStore([{ name: "manifest.json", data: Buffer.from("{}") }]);
  assert.equal(zip.readUInt16LE(8), 0);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
});
