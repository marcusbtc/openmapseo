import assert from "node:assert/strict";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { describe, it } from "node:test";

import {
  areaLabels,
  batchBody,
  BODY_SECTIONS,
  closingNumbers,
  type Issue,
  issueProblems,
  LABELS,
  labelChanges,
  nextVersion,
  type PullRequest,
  pullRequestProblems,
  releaseProblems,
  sectionText,
  TYPES,
} from "../../scripts/repository-standards.mjs";

const pullRequest = (changes: Partial<PullRequest> = {}): PullRequest => ({
  number: 20,
  title: "fix(cron): run a few jobs at a time",
  body: BODY_SECTIONS.map((section) => `## ${section}\ntext\n`).join("\n"),
  branch: "fix/cron-throughput",
  base: "dev",
  merged: false,
  fork: false,
  labels: ["type: fix", "area: platform"],
  files: [{ path: "src/platform/cron/pool.ts", changes: 10 }],
  closesPullRequests: [],
  ...changes,
});

const issue = (changes: Partial<Issue> = {}): Issue => ({
  body: "### Problem\n\ntext\n\n### Done when\n\n- [x] the page opens\n- [X] the test covers it",
  labels: ["type: fix"],
  closed: true,
  completed: true,
  comments: ["## Outcome\nShipped in #30."],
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

  it("accepts the branch that a cloud session names by itself", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ branch: "claude/project-thread-p1x0i5" })), []);
    assert.match(pullRequestProblems(pullRequest({ branch: "claude/" })).join("\n"), /branch/);
  });

  it("sends every change to dev, except a batch and an urgent fix", () => {
    assert.match(pullRequestProblems(pullRequest({ base: "main" })).join("\n"), /base is main; change it to dev/);
    assert.deepEqual(pullRequestProblems(pullRequest({ base: "main", labels: ["type: fix", "area: platform", "urgent"] })), []);
    assert.deepEqual(pullRequestProblems(pullRequest({ base: "main", branch: "release/2026-12-24", labels: ["type: fix", "area: platform", "skip release notes"] })), []);
    assert.deepEqual(pullRequestProblems(pullRequest({ base: "main", merged: true })), []);
  });

  it("keeps dev alive: the batch comes from a copy of it", () => {
    assert.match(pullRequestProblems(pullRequest({ base: "main", branch: "dev" })).join("\n"), /open the batch from a copy named release/);
  });

  it("writes a batch that lists each pull request and closes its issues once", () => {
    const body = batchBody([
      { number: 40, title: "fix(grid): keep the zoom", issues: [7, 9] },
      { number: 41, title: "feat(posts): plan a month", issues: [9] },
    ]);
    assert.match(body, /^- #40 fix\(grid\): keep the zoom$/m);
    assert.deepEqual(body.match(/^- fixes #\d+$/gm), ["- fixes #7", "- fixes #9"]);
    assert.deepEqual(pullRequestProblems(pullRequest({ base: "main", branch: "release/2026-12-24", labels: ["type: fix", "area: platform", "skip release notes"], body })), ['"## Verification" is empty']);
  });

  it("accepts a release branch", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ branch: "chore/release-v0.2.0" })), []);
  });

  it("names each description section that is missing or empty", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ body: "## Why\ntext\n\n## Verification\n\n## Scope\nall" })), [
      'description has no "## What changed" section',
      '"## Verification" is empty',
    ]);
  });

  it("rejects a description that would close another pull request", () => {
    assert.match(pullRequestProblems(pullRequest({ closesPullRequests: [28] })).join("\n"), /would close pull request #28/);
  });

  it("checks only the labels of a pull request older than the rules", () => {
    assert.deepEqual(pullRequestProblems(pullRequest({ number: 2, title: "Run cron work", body: "" })), []);
  });
});

describe("updates from Dependabot", () => {
  const read = (text: string, pattern: RegExp) => pattern.exec(text)?.[1] ?? "";

  it("come as one pull request for the actions and one for the packages, into dev, with a branch and a title that follow the rules", () => {
    const updates = readFileSync(".github/dependabot.yml", "utf8").split(/^ {2}- package-ecosystem: /m).slice(1);
    assert.deepEqual(updates.map((update) => read(update, /^(.+)/)), ["github-actions", "npm"]);
    for (const update of updates) {
      const group = read(update, /^ {4}groups:\n {6}([a-z]+):\n {8}patterns: \["\*"\]$/m);
      const opened = pullRequest({
        title: `${read(update, /^ {6}prefix: ([a-z]+)$/m)}(deps): bump the ${group} group across 2 directories with 12 updates`,
        branch: read(update, /^ {6}template: "([^"]+)"$/m).replace("{name}", `${group}-a1b2c3d4e5`),
        base: read(update, /^ {4}target-branch: (.+)$/m),
        labels: [read(update, /^ {4}labels: \["([^"]+)"\]$/m), "area: repository"],
        files: [{ path: "package.json", changes: 24 }],
      });
      assert.deepEqual(pullRequestProblems(opened), []);
      assert.equal(opened.base, "dev");
    }
  });
});

describe("closing words", () => {
  it("finds every number that GitHub may close", () => {
    assert.deepEqual(closingNumbers("The open fixes #27, #28, #30 and #36 stay. Closes #4. See #9."), [27, 28, 30, 36, 4]);
    assert.deepEqual(closingNumbers("Resolved: #7\nprefixes #8, a fix for #5"), [7]);
  });
});

describe("issue standards", () => {
  it("accepts a finished issue and an open one that can start", () => {
    assert.deepEqual(issueProblems(issue()), []);
    assert.deepEqual(issueProblems(issue({ closed: false, completed: false, comments: [], body: "### Done when\n\n- [ ] the page opens" })), []);
  });

  it("rejects an issue without a type or without a checklist", () => {
    assert.deepEqual(issueProblems(issue({ closed: false, labels: [], body: "### Done when\n\n_No response_" })), [
      'needs one "type: " label and has 0',
      'has no checklist under "Done when"',
    ]);
  });

  it("rejects an issue closed with an open item or without its outcome", () => {
    const problems = issueProblems(issue({ body: "### Done when\n\n- [x] a\n- [ ] the page opens", comments: ["done"] }));
    assert.match(problems[0], /open item: the page opens/);
    assert.match(problems[1], /links the pull request and the proof/);
  });

  it("asks only for the reason when the issue will not be done", () => {
    const body = "### Done when\n\n- [ ] the page opens";
    assert.match(issueProblems(issue({ body, completed: false, comments: [] })).join("\n"), /gives the reason/);
    assert.deepEqual(issueProblems(issue({ body, completed: false, comments: ["## Outcome\nThe page was removed."] })), []);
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

  it("puts the credits and the questions about sales in the billing area", () => {
    for (const path of ["src/platform/selling/account.ts", "src/platform/credits/mode.ts", "src/features/credits/share.ts", "src/features/gbp/ledger.ts"]) {
      assert.deepEqual(areaLabels([{ path, changes: 5 }]), ["area: billing"], path);
    }
    assert.deepEqual(areaLabels([{ path: "src/platform/config.ts", changes: 5 }]), ["area: platform"]);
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
    for (const section of BODY_SECTIONS) assert.notEqual(sectionText(template, section), null, section);
  });

  it("gives every issue form one type label and a checklist", () => {
    const defined = new Set(LABELS.map((label) => label.name));
    const forms = readdirSync(".github/ISSUE_TEMPLATE").filter((name) => name !== "config.yml");
    assert.ok(forms.length >= 3);
    for (const name of forms) {
      const form = readFileSync(`.github/ISSUE_TEMPLATE/${name}`, "utf8");
      const label = /^labels: \["(type: [a-z]+)"\]$/m.exec(form)?.[1];
      assert.ok(label && defined.has(label), name);
      assert.match(form, /^ {6}label: Done when$/m, name);
    }
  });

  it("shows Claude Code the same skill as the other agents", () => {
    const skill = "skills/repository-standards/SKILL.md";
    assert.equal(realpathSync(`.claude/${skill}`), realpathSync(`.agents/${skill}`));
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
