import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { forgetPublication, readPublications, recordPublication } from "./published";

const directory = mkdtempSync(path.join(tmpdir(), "published-"));
const ACCOUNT = "account12345";

describe("posts published on Google", () => {
  after(() => rmSync(directory, { recursive: true, force: true }));

  it("starts empty", async () => {
    assert.deepEqual(await readPublications(directory, ACCOUNT), {});
  });

  it("records a publication per post and keeps the others", async () => {
    await recordPublication(directory, ACCOUNT, "post-one", { at: "2027-01-01T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/3" });
    await recordPublication(directory, ACCOUNT, "post-two", { at: "2027-01-02T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/4" });
    assert.deepEqual(await readPublications(directory, ACCOUNT), {
      "post-one": { at: "2027-01-01T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/3" },
      "post-two": { at: "2027-01-02T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/4" },
    });
    assert.deepEqual(await readPublications(directory, "otheraccount1"), {});
  });

  it("forgets a deleted post", async () => {
    await forgetPublication(directory, ACCOUNT, "post-one");
    await forgetPublication(directory, ACCOUNT, "never-there");
    assert.deepEqual(Object.keys(await readPublications(directory, ACCOUNT)), ["post-two"]);
  });

  it("keeps every publication recorded or forgotten at the same time", async () => {
    const account = "sametimeacct1";
    await recordPublication(directory, account, "post-old", { at: "2027-01-01T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/1" });
    await Promise.all([
      recordPublication(directory, account, "post-a", { at: "2027-01-03T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/5" }),
      recordPublication(directory, account, "post-b", { at: "2027-01-03T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/6" }),
      forgetPublication(directory, account, "post-old"),
    ]);
    assert.deepEqual(Object.keys(await readPublications(directory, account)).sort(), ["post-a", "post-b"]);
  });

  it("ignores a broken file and broken entries", async () => {
    writeFileSync(path.join(directory, "brokenaccount.published.json"), "{not json");
    assert.deepEqual(await readPublications(directory, "brokenaccount"), {});
    writeFileSync(path.join(directory, "mixedaccount1.published.json"), JSON.stringify({ "good-post": { at: "a", googleName: "b" }, "bad post": { at: "a", googleName: "b" }, "no-name": { at: "a" } }));
    assert.deepEqual(await readPublications(directory, "mixedaccount1"), { "good-post": { at: "a", googleName: "b" } });
  });

  it("refuses an account or post id that is not one", async () => {
    await assert.rejects(recordPublication(directory, "../evil", "post-one", { at: "a", googleName: "b" }), /Invalid account/);
    await assert.rejects(recordPublication(directory, ACCOUNT, "../evil", { at: "a", googleName: "b" }), /Invalid post/);
  });
});
