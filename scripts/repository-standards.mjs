import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const TYPES = {
  feat: "type: feature",
  fix: "type: fix",
  perf: "type: performance",
  refactor: "type: refactor",
  docs: "type: docs",
  test: "type: maintenance",
  build: "type: maintenance",
  ci: "type: maintenance",
  chore: "type: maintenance",
};

export const AREAS = [
  { label: "area: site", paths: ["src/app/page.tsx", "src/features/site/", "src/platform/public-site/"] },
  { label: "area: api", paths: ["src/features/account-api/", "src/features/mcp-auth/", "docs/account-api.md"] },
  { label: "area: billing", paths: ["src/features/billing/", "src/features/gbp/ledger", "src/features/gbp/record", "src/features/gbp/prices"] },
  { label: "area: extension", paths: ["extension/"] },
  { label: "area: platform", paths: ["src/platform/", "prisma/"] },
  { label: "area: deploy", paths: ["Dockerfile", "docker/", "docker-compose.yml", "ecosystem.config.cjs", "scripts/"] },
  { label: "area: app", paths: ["src/", "messages/"] },
  { label: "area: repository", paths: [""] },
];

export const BREAKING_LABEL = "breaking";
export const SKIP_NOTES_LABEL = "skip release notes";

export const LABELS = [
  { name: "type: feature", color: "1f6feb", description: "Adds something a user or an API client can do" },
  { name: "type: fix", color: "d73a4a", description: "Corrects wrong behavior" },
  { name: "type: performance", color: "8250df", description: "Makes existing behavior faster or cheaper" },
  { name: "type: refactor", color: "6e7781", description: "Changes structure, not behavior" },
  { name: "type: docs", color: "0075ca", description: "Changes documentation only" },
  { name: "type: maintenance", color: "bfc5cc", description: "Tests, build, CI, dependencies and tooling" },
  { name: "area: site", color: "c2e0c6", description: "Sign-in entry, link previews and public addresses" },
  { name: "area: api", color: "c2e0c6", description: "Account API and MCP" },
  { name: "area: billing", color: "c2e0c6", description: "Credits, ledger and payments" },
  { name: "area: extension", color: "c2e0c6", description: "Chrome extension" },
  { name: "area: platform", color: "c2e0c6", description: "Shared infrastructure and database" },
  { name: "area: deploy", color: "c2e0c6", description: "Docker, boot and operations scripts" },
  { name: "area: app", color: "c2e0c6", description: "Signed-in app" },
  { name: "area: repository", color: "c2e0c6", description: "Contributor tooling, docs and configuration" },
  { name: BREAKING_LABEL, color: "b60205", description: "Needs a change from self-hosters or API clients on upgrade" },
  { name: "urgent", color: "b60205", description: "The owner asked to publish this one alone, straight to main" },
  { name: SKIP_NOTES_LABEL, color: "ededed", description: "Leave out of the generated release notes" },
];

export const BODY_SECTIONS = ["Why", "What changed", "Verification"];
export const TITLE_MAX = 80;
export const AREA_SHARE = 0.2;
export const FIRST_ENFORCED_PULL_REQUEST = 14;
export const DEV_BRANCH = "dev";
export const URGENT_LABEL = "urgent";
export const BATCH_SIZE = 20;
const BATCH_BRANCH = /^release\/\d{4}-\d{2}-\d{2}(-\d+)?$/;
export const OUTCOME_HEADING = "## Outcome";

const TYPE_NAMES = Object.keys(TYPES).join("|");
const TITLE = new RegExp(`^(${TYPE_NAMES})(\\([a-z0-9-]+\\))?(!)?: \\S.*[^.\\s]$`);
const BRANCH = new RegExp(`^(${TYPE_NAMES})/[a-z0-9]+(?:[.-][a-z0-9]+)*$`);
const SESSION_BRANCH = /^claude\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+((?:#\d+(?:,\s*and\s+|,\s*|\s+and\s+)?)+)/gi;
const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;
const GENERATED = new Set(["package-lock.json"]);

export function parseTitle(title) {
  const match = TITLE.exec(title);
  return match ? { type: match[1], breaking: Boolean(match[3]) } : null;
}

export function areaLabels(files) {
  const lines = new Map();
  let total = 0;
  for (const file of files) {
    if (GENERATED.has(file.path)) continue;
    const { label } = AREAS.find((area) => area.paths.some((prefix) => file.path.startsWith(prefix)));
    lines.set(label, (lines.get(label) ?? 0) + file.changes);
    total += file.changes;
  }
  const ranked = [...lines].sort((a, b) => b[1] - a[1]);
  return ranked.filter(([, count], index) => index === 0 || count / total >= AREA_SHARE).map(([label]) => label);
}

export function expectedLabels(pullRequest) {
  const title = parseTitle(pullRequest.title);
  const type = title?.type ?? BRANCH.exec(pullRequest.branch)?.[1];
  return [
    ...(type ? [TYPES[type]] : []),
    ...areaLabels(pullRequest.files),
    ...(title?.breaking || pullRequest.labels.includes(BREAKING_LABEL) ? [BREAKING_LABEL] : []),
    ...(pullRequest.branch === DEV_BRANCH || BATCH_BRANCH.test(pullRequest.branch) ? [SKIP_NOTES_LABEL] : []),
  ];
}

const managed = (label) => label.startsWith("type: ") || label.startsWith("area: ") || label === BREAKING_LABEL;

export function labelChanges(pullRequest) {
  const expected = expectedLabels(pullRequest);
  return {
    add: expected.filter((label) => !pullRequest.labels.includes(label)),
    remove: pullRequest.labels.filter((label) => managed(label) && !expected.includes(label)),
  };
}

export function closingNumbers(text) {
  const found = [...text.matchAll(CLOSING)].flatMap((match) => match[1].match(/\d+/g).map(Number));
  return [...new Set(found)];
}

export function sectionText(body, heading) {
  const lines = body.split("\n");
  const start = lines.findIndex((line) => new RegExp(`^#{2,3} ${heading}\\s*$`).test(line));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,3} /.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

function baseProblem({ base, branch, labels, merged }) {
  if (merged || base !== "main" || BATCH_BRANCH.test(branch) || labels.includes(URGENT_LABEL)) return [];
  if (branch === DEV_BRANCH) return [`branch is ${DEV_BRANCH}; GitHub deletes the branch of a merged pull request, so open the batch from a copy named release/YYYY-MM-DD`];
  return [`base is main; change it to ${DEV_BRANCH}, or add the label "${URGENT_LABEL}" when the owner asked to publish this one alone`];
}

export function batchBody(pullRequests) {
  const issues = [...new Set(pullRequests.flatMap((pullRequest) => pullRequest.issues))];
  return [
    `## Why\n\nPublishes ${pullRequests.length} pull requests from ${DEV_BRANCH} with one run of the checks and one deploy.`,
    `## What changed\n\n${pullRequests.map(({ number, title }) => `- #${number} ${title}`).join("\n")}`,
    ...(issues.length ? [`## Issues\n\n${issues.map((number) => `- fixes #${number}`).join("\n")}`] : []),
    "## Verification\n",
  ].join("\n\n");
}

export function pullRequestProblems(pullRequest) {
  const problems = [];
  const { add, remove } = labelChanges(pullRequest);
  if (add.length) problems.push(`missing labels: ${add.join(", ")}`);
  if (remove.length) problems.push(`wrong labels: ${remove.join(", ")}`);
  if (pullRequest.number < FIRST_ENFORCED_PULL_REQUEST) return problems;

  const title = parseTitle(pullRequest.title);
  if (!title) problems.push(`title is not "type(scope): summary" with a type in ${TYPE_NAMES}, or it ends with a period`);
  if (pullRequest.title.length > TITLE_MAX) problems.push(`title has ${pullRequest.title.length} characters, the limit is ${TITLE_MAX}`);
  if (title && !title.breaking && pullRequest.labels.includes(BREAKING_LABEL)) problems.push(`label "${BREAKING_LABEL}" needs "!" before the colon in the title`);
  const branchIsNamed = pullRequest.fork || pullRequest.branch === DEV_BRANCH || BATCH_BRANCH.test(pullRequest.branch) || BRANCH.test(pullRequest.branch) || SESSION_BRANCH.test(pullRequest.branch);
  if (!branchIsNamed) problems.push(`branch "${pullRequest.branch}" is not "type/kebab-case-name"`);
  problems.push(...baseProblem(pullRequest));
  for (const section of BODY_SECTIONS) {
    const text = sectionText(pullRequest.body, section);
    if (text === null) problems.push(`description has no "## ${section}" section`);
    else if (!text) problems.push(`"## ${section}" is empty`);
  }
  for (const number of pullRequest.closesPullRequests) {
    problems.push(`description would close pull request #${number}; write its number without "fixes", "closes" or "resolves"`);
  }
  return problems;
}

export function issueProblems(issue) {
  const problems = [];
  const types = issue.labels.filter((label) => label.startsWith("type: "));
  if (types.length !== 1) problems.push(`needs one "type: " label and has ${types.length}`);
  const boxes = (sectionText(issue.body, "Done when") ?? "").match(/^\s*[-*] \[[ xX]\] \S.*$/gm) ?? [];
  if (!boxes.length) problems.push('has no checklist under "Done when"');
  if (!issue.closed) return problems;
  if (issue.completed) {
    for (const box of boxes.filter((line) => line.includes("[ ]"))) problems.push(`closed with an open item: ${box.trim().slice(6)}`);
  }
  if (!issue.comments.some((comment) => comment.trimStart().startsWith(`${OUTCOME_HEADING}\n`))) {
    const content = issue.completed ? "links the pull request and the proof" : "gives the reason";
    problems.push(`closed without a comment that starts with "${OUTCOME_HEADING}" and ${content}`);
  }
  return problems;
}

export function parseVersion(tag) {
  const match = VERSION.exec(tag);
  return match ? match.slice(1).map(Number) : null;
}

export function compareVersions(a, b) {
  const index = a.findIndex((part, position) => part !== b[position]);
  return index < 0 ? 0 : a[index] - b[index];
}

export function nextVersion(tag, pullRequests) {
  const [major, minor, patch] = parseVersion(tag);
  const breaking = pullRequests.some((pullRequest) => pullRequest.labels.includes(BREAKING_LABEL));
  if (major === 0) return breaking ? `v0.${minor + 1}.0` : `v0.${minor}.${patch + 1}`;
  if (breaking) return `v${major + 1}.0.0`;
  if (pullRequests.some((pullRequest) => pullRequest.labels.includes(TYPES.feat))) return `v${major}.${minor + 1}.0`;
  return `v${major}.${minor}.${patch + 1}`;
}

export function releaseProblems(release) {
  const version = parseVersion(release.tag);
  if (!version) return ["tag is not vMAJOR.MINOR.PATCH"];
  const problems = [];
  if (!release.onMain) problems.push("tag points to a commit outside main");
  if (`v${release.packageVersion}` !== release.tag) problems.push(`package.json says ${release.packageVersion} at this tag`);
  return problems;
}

function gh(...args) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const api = (path) => JSON.parse(gh("api", `repos/{owner}/{repo}/${path}`));
const apiPages = (path) => JSON.parse(gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/${path}`)).flat();

const plain = (text) => (text ?? "").replaceAll("\r\n", "\n");

function toPullRequest(raw) {
  const body = plain(raw.body);
  return {
    number: raw.number,
    title: raw.title,
    body,
    branch: raw.head.ref,
    base: raw.base.ref,
    merged: Boolean(raw.merged_at),
    fork: raw.head.repo?.full_name !== raw.base.repo.full_name,
    labels: raw.labels.map((label) => label.name),
    files: apiPages(`pulls/${raw.number}/files?per_page=100`).map((file) => ({ path: file.filename, changes: file.changes })),
    closesPullRequests: raw.merged_at ? [] : closingNumbers(body).filter((number) => api(`issues/${number}`).pull_request),
  };
}

function readIssue(number) {
  const raw = api(`issues/${number}`);
  if (raw.pull_request) throw new Error(`#${number} is a pull request. Use: check ${number}`);
  return {
    body: plain(raw.body),
    labels: raw.labels.map((label) => label.name),
    closed: raw.state === "closed",
    completed: raw.state_reason === "completed",
    comments: apiPages(`issues/${number}/comments?per_page=100`).map((comment) => plain(comment.body)),
  };
}

const readPullRequest = (number) => toPullRequest(api(`pulls/${number}`));

function readPullRequests() {
  return apiPages("pulls?state=all&per_page=100")
    .filter((raw) => raw.state === "open" || raw.merged_at)
    .sort((a, b) => a.number - b.number)
    .map(toPullRequest);
}

const readReleases = () => apiPages("releases?per_page=100").filter((release) => !release.draft);

function readRelease(release) {
  const tag = release.tag_name;
  const { status } = api(`compare/main...${tag}`);
  const file = api(`contents/package.json?ref=${tag}`);
  return {
    tag,
    onMain: status === "identical" || status === "behind",
    packageVersion: JSON.parse(Buffer.from(file.content, "base64").toString("utf8")).version,
  };
}

function report(name, problems) {
  console.log(problems.length ? `FAIL ${name}` : `ok   ${name}`);
  for (const problem of problems) console.log(`     ${problem}`);
  if (problems.length) process.exitCode = 1;
}

function syncLabels() {
  const existing = new Set(apiPages("labels?per_page=100").map((label) => label.name));
  for (const { name, color, description } of LABELS) {
    const [method, path] = existing.has(name) ? ["PATCH", `labels/${encodeURIComponent(name)}`] : ["POST", "labels"];
    const nameField = method === "POST" ? ["-f", `name=${name}`] : [];
    gh("api", "--silent", "--method", method, `repos/{owner}/{repo}/${path}`, ...nameField, "-f", `color=${color}`, "-f", `description=${description}`);
  }
  console.log(`${LABELS.length} labels synced`);
}

function applyLabels(pullRequest) {
  const { add, remove } = labelChanges(pullRequest);
  const path = `repos/{owner}/{repo}/issues/${pullRequest.number}/labels`;
  if (add.length) gh("api", "--silent", "--method", "POST", path, ...add.flatMap((label) => ["-f", `labels[]=${label}`]));
  for (const label of remove) gh("api", "--silent", "--method", "DELETE", `${path}/${encodeURIComponent(label)}`);
  console.log(`#${pullRequest.number} ${expectedLabels(pullRequest).join(", ")}${add.length + remove.length ? "" : " (unchanged)"}`);
}

function audit() {
  for (const pullRequest of readPullRequests()) report(`#${pullRequest.number} ${pullRequest.title}`, pullRequestProblems(pullRequest));
  for (const release of readReleases()) report(release.tag_name, releaseProblems(readRelease(release)));
}

function next() {
  const latest = readReleases()
    .map((release) => release.tag_name)
    .filter(parseVersion)
    .sort((a, b) => compareVersions(parseVersion(b), parseVersion(a)))[0];
  if (!latest) throw new Error("No published release to count from.");
  const pages = JSON.parse(gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/compare/${latest}...main?per_page=100`));
  const numbers = pages.flatMap((page) => page.commits).flatMap((commit) => /^Merge pull request #(\d+) /.exec(commit.commit.message)?.[1] ?? []);
  if (!numbers.length) {
    console.log(`Nothing merged since ${latest}`);
    return;
  }
  const pullRequests = [...new Set(numbers)].map((number) => readPullRequest(Number(number)));
  console.log(`${latest} -> ${nextVersion(latest, pullRequests)}`);
  for (const pullRequest of pullRequests) console.log(`#${pullRequest.number} [${pullRequest.labels.join(", ")}] ${pullRequest.title}`);
}

function readBatch() {
  const pages = JSON.parse(gh("api", "--paginate", "--slurp", `repos/{owner}/{repo}/compare/main...${DEV_BRANCH}?per_page=100`));
  const messages = pages.flatMap((page) => page.commits).map((commit) => commit.commit.message);
  const numbers = messages.flatMap((message) => /^Merge pull request #(\d+) /.exec(message)?.[1] ?? []);
  return [...new Set(numbers)].map((number) => {
    const raw = api(`pulls/${number}`);
    const issues = closingNumbers(plain(raw.body)).filter((target) => !api(`issues/${target}`).pull_request);
    return { number: raw.number, title: raw.title, issues };
  });
}

function batch() {
  const pullRequests = readBatch();
  console.error(`${pullRequests.length} of ${BATCH_SIZE} pull requests wait in ${DEV_BRANCH}`);
  if (pullRequests.length) console.log(batchBody(pullRequests));
}

const USAGE = `Usage: node scripts/repository-standards.mjs <command>
  labels            create or update the repository labels
  label <n|all>     set the type and area labels of a pull request
  check <n>         check the title, branch, description and labels of a pull request
  check-issue <n>   check that an issue can start, or that a closed one is finished
  batch             print how many pull requests wait in dev, and the description of the one that publishes them
  audit             check every open or merged pull request and every release
  next              print the next version and the pull requests in it`;

function main([command, target]) {
  const number = Number(target);
  if (command === "labels") syncLabels();
  else if (command === "label" && target === "all") readPullRequests().forEach(applyLabels);
  else if (command === "label" && number > 0) applyLabels(readPullRequest(number));
  else if (command === "check" && number > 0) report(`#${number}`, pullRequestProblems(readPullRequest(number)));
  else if (command === "check-issue" && number > 0) report(`#${number}`, issueProblems(readIssue(number)));
  else if (command === "batch") batch();
  else if (command === "audit") audit();
  else if (command === "next") next();
  else {
    console.error(USAGE);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
