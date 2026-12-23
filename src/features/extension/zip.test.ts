import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { crc32, extensionFiles, extensionVersion, withServer, zipStore } from "./zip";

const EXTENSION = fileURLToPath(new URL("../../../extension", import.meta.url));

describe("extension zip", () => {
  it("packs what Chrome loads and leaves the tooling out", () => {
    const names = extensionFiles(EXTENSION).map((file) => file.name);
    for (const wanted of ["manifest.json", "background.js", "content.js", "popup.html", "icons/128.png", "_locales/en/messages.json"]) assert.ok(names.includes(wanted), wanted);
    for (const name of names) assert.equal(/^(test|node_modules|sample|script|dist)\//.test(name) || name === "package.json" || name.endsWith(".d.mts"), false, name);
  });

  it("ships the address and the prices of the server it was downloaded from", async () => {
    const files = withServer(extensionFiles(EXTENSION), { origin: "http://localhost:3123/", quick: 3, full: null });
    assert.equal(files.length, extensionFiles(EXTENSION).length);
    const text = (name: string) => Buffer.from(files.find((file) => file.name === name)?.data ?? []).toString("utf8");
    const file = path.join(mkdtempSync(path.join(tmpdir(), "oms-config-")), "config.mjs");
    writeFileSync(file, text("lib/config.mjs"));
    const shipped = (await import(pathToFileURL(file).href)) as { SERVER: unknown };
    assert.deepEqual(shipped.SERVER, { origin: "http://localhost:3123", quick: 3, full: null });
    const manifest = JSON.parse(text("manifest.json"));
    assert.deepEqual(manifest.host_permissions, ["http://localhost/*"]);
    assert.equal(manifest.version, extensionVersion(files));
  });

  it("refuses a package without the files it has to change", () => {
    assert.throws(() => withServer([{ name: "manifest.json", data: Buffer.from("{}") }], { origin: "https://app.example", quick: 2, full: 5 }), /lib\/config\.mjs/);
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
