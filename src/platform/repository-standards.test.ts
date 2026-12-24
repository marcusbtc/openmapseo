import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  areaLabels,
  BODY_SECTIONS,
  LABELS,
  labelChanges,
  nextVersion,
  type PullRequest,
  pullRequestProblems,
  releaseProblems,
  TYPES,
} from "../../scripts/repository-standards.mjs";

const pullRequest = (changes: Partial<PullRequest> = {}): PullRequest => ({
  number: 20,
  title: "fix(cron): run a few jobs at a time",
  body: BODY_SECTIONS.map((section) => `## ${section}\ntext\n`).join("\n"),
  branch: "fix/cron-throughput",
  fork: false,
  labels: ["type: fix", "area: platform"],
  files: [{ path: "src/platform/cron/pool.ts", changes: 10 }],
  ...changes,
});

describe("pull request standards", () => {
  it("accepts a pull request that follows every rule", () => {
    assert.deepEqual(pullRequestProblems(pullRequest()), []);
  });

  for (const title of ["Run a few jobs at a time", "feature: add a grid", "fix(Cron): run jobs", "fix: run jobs.", "fix:run jobs"]) {
    it(`rejects the title "${title}"`, () => {
      assert.match(pullRequestProblems(pullRequest({ title })).join("\n"), /title is not/);
    });
  }

  it("rejects a title over the limit", () => {
    assert.match(pullRequestProblems(pullRequest({ title: `fix: ${"a".repeat(90)}` })).join("\n"), /the limit is/);
  });

  it("rejects a branch without a type, except from a fork", () => {
    assert.match(pullRequestProblems(pullRequest({ branch: "cron-throughput" })).join("\n"), /branch/);
    assert.deepEqual(pullRequestProblems(pullRequest({ branch: "main", fork: true })), []);
  });

  it("accepts a release branch", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ branch: "chore/release-v0.2.0" })), []);
  });

  it("names each missing description section", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ body: "## Why\ntext" })), [
      'description has no "## What changed" section',
      'description has no "## Verification" section',
    ]);
  });

  it("checks only the labels of a pull request older than the rules", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ number: 2, title: "Run cron work", body: "" })), []);
  });
});

describe("labels", () => {
  it("replaces wrong type and area labels and keeps the others", () => {
    const { add, remove } = labelChanges(pullRequest({ labels: ["type: feature", "area: app", "good first issue"] }));
    assert.deepEqual(add, ["type: fix", "area: platform"]);
    assert.deepEqual(remove, ["type: feature", "area: app"]);
  });

  it("marks a title with ! as breaking and keeps a breaking label set by hand", () => {
    assert.deepEqual(labelChanges(pullRequest({ title: "fix(cron)!: rename the job" })).add, ["breaking"]);
    assert.deepEqual(labelChanges(pullRequest({ number: 6, labels: ["type: fix", "area: platform", "breaking"] })), { add: [], remove: [] });
  });

  it("leaves small side edits and the lockfile out of the areas", () => {
    const files = [
      { path: "package-lock.json", changes: 9000 },
      { path: "src/features/site/public.ts", changes: 90 },
      { path: "messages/en.json", changes: 10 },
    ];
    assert.deepEqual(areaLabels(files), ["area: site"]);
  });

  it("gives every label in use a definition", () => {
    const defined = new Set(LABELS.map((label) => label.name));
    const config = readFileSync(".github/release.yml", "utf8");
    const listed = [...config.matchAll(/^ {8}- "?([^"\n]+)"?$/gm)].map((match) => match[1]).filter((name) => name !== "*");
    assert.ok(listed.length >= 7);
    for (const name of [...listed, ...Object.values(TYPES)]) assert.ok(defined.has(name), name);
    for (const type of Object.values(TYPES)) assert.ok(listed.includes(type), `${type} has no release notes section`);
  });

  it("offers every required section in the pull request template", () => {
    const template = readFileSync(".github/pull_request_template.md", "utf8");
    for (const section of BODY_SECTIONS) assert.match(template, new RegExp(`^## ${section}$`, "m"));
  });
});

describe("releases", () => {
  const labels = (...names: string[]) => ({ labels: names });

  it("moves the middle number of a beta version only for a breaking change", () => {
    assert.equal(nextVersion("v0.2.0", [labels("type: fix"), labels("type: feature")]), "v0.2.1");
    assert.equal(nextVersion("v0.2.4", [labels("type: feature"), labels("type: refactor", "breaking")]), "v0.3.0");
  });

  it("takes the largest change as the version step after 1.0.0", () => {
    assert.equal(nextVersion("v1.2.0", [labels("type: fix")]), "v1.2.1");
    assert.equal(nextVersion("v1.2.3", [labels("type: fix"), labels("type: feature")]), "v1.3.0");
    assert.equal(nextVersion("v1.2.3", [labels("type: feature"), labels("type: refactor", "breaking")]), "v2.0.0");
  });

  it("reports a tag outside main, a bad tag and a version that does not match", () => {
    assert.deepEqual(releaseProblems({ tag: "v2.0.0", onMain: true, packageVersion: "2.0.0" }), []);
    assert.deepEqual(releaseProblems({ tag: "v2.1.0", onMain: false, packageVersion: "2.0.0" }), [
      "tag points to a commit outside main",
      "package.json says 2.0.0 at this tag",
    ]);
    assert.equal(releaseProblems({ tag: "2.1", onMain: true, packageVersion: "2.1.0" }).length, 1);
  });
});
