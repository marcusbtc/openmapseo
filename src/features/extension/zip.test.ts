import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { verifyToken } from "../../../extension/lib/pairing.mjs";

import { seedPair, signToken } from "./token";
import { crc32, extensionFiles, extensionVersion, publicKeyModule, withPublicKey, zipStore } from "./zip";

const EXTENSION = fileURLToPath(new URL("../../../extension", import.meta.url));

describe("extension zip", () => {
  it("packs what Chrome loads and leaves the tooling out", () => {
    const names = extensionFiles(EXTENSION).map((file) => file.name);
    for (const wanted of ["manifest.json", "background.js", "content.js", "popup.html", "icons/128.png", "_locales/en/messages.json"]) assert.ok(names.includes(wanted), wanted);
    for (const name of names) assert.equal(/^(test|node_modules|sample|script|dist)\//.test(name) || name === "package.json" || name.endsWith(".d.mts"), false, name);
  });

  it("ships the public key of the server that issues the pairing codes", async () => {
    const pair = seedPair(new Uint8Array(32).fill(7));
    const files = withPublicKey(extensionFiles(EXTENSION), pair.publicKey);
    const packed = files.find((file) => file.name === "lib/public-key.mjs");
    assert.ok(packed);
    const folder = mkdtempSync(path.join(tmpdir(), "oms-key-"));
    const file = path.join(folder, "public-key.mjs");
    writeFileSync(file, packed.data);
    const shipped = (await import(pathToFileURL(file).href)) as { PUBLIC_KEY: Uint8Array };
    assert.deepEqual(Array.from(shipped.PUBLIC_KEY), Array.from(pair.publicKey));
    const code = signToken(pair.privateKey, { v: 1, exp: Math.floor(Date.now() / 1000) + 60, jti: "pairing-code-1" });
    assert.deepEqual(await verifyToken(code, shipped.PUBLIC_KEY), { ok: true, token: code });
    const other = seedPair(new Uint8Array(32).fill(9));
    const foreign = signToken(other.privateKey, { v: 1, exp: Math.floor(Date.now() / 1000) + 60, jti: "pairing-code-2" });
    assert.deepEqual(await verifyToken(foreign, shipped.PUBLIC_KEY), { ok: false, code: "signature" });
    assert.equal(files.length, extensionFiles(EXTENSION).length);
  });

  it("refuses a public key of the wrong size or a package without the key file", () => {
    assert.throws(() => withPublicKey(extensionFiles(EXTENSION), new Uint8Array(31)));
    assert.throws(() => withPublicKey([{ name: "manifest.json", data: Buffer.from("{}") }], new Uint8Array(32)));
    assert.match(publicKeyModule(new Uint8Array(32)), /^export const PUBLIC_KEY = new Uint8Array\(\[0(, 0){31}\]\);\n$/);
  });

  it("reads the version from the manifest", () => {
    assert.match(extensionVersion(extensionFiles(EXTENSION)), /^[0-9]+\.[0-9]+/);
    assert.equal(extensionVersion([]), "0");
    assert.equal(extensionVersion([{ name: "manifest.json", data: Buffer.from('{"version":"<x>"}') }]), "0");
  });

  it("computes the standard CRC-32", () => {
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  });

  it("writes an archive that unzip accepts", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "oms-zip-"));
    const file = path.join(folder, "extension.zip");
    writeFileSync(file, zipStore(extensionFiles(EXTENSION)));
    const listing = execFileSync("unzip", ["-t", file], { encoding: "utf8" });
    assert.match(listing, /No errors detected/);
    assert.match(listing, /manifest\.json/);
  });
});
