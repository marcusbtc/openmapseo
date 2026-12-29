import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const BUSINESS_COLUMN = "profileId";
const SUBJECTS = {
  "account.prisma": "Account, team and API",
  "auth.prisma": "Sign-in and agents",
  "billing.prisma": "Credits and payments",
  "google-profiles.prisma": "Google profiles",
  "rankings.prisma": "Rankings and AI answers",
  "research.prisma": "Readings and research",
  "reviews.prisma": "Reviews",
};
const BASE_FILE = "prisma/schema.base.prisma";
const MODELS_FOLDER = "prisma/models";

export function readModels(schema) {
  return [...schema.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, name, body]) => {
    const fields = body.split("\n").map((line) => line.trim().split(/\s+/));
    const table = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? name;
    const owners = body.split("\n").filter((line) => /@relation\(.*fields:/.test(line)).map((line) => line.trim().split(/\s+/)[1].replace("?", ""));
    return { name, table, owners: [...new Set(owners)], aboutOneBusiness: fields.some(([field]) => field === BUSINESS_COLUMN) };
  });
}

const listNode = (id, title, models) => `  ${id}["<b>${title}</b><br/>${models.map(({ name }) => name).join("<br/>")}"]`;

export function dataDiagram(models) {
  const parents = new Set(models.flatMap(({ owners }) => owners));
  const listed = models.filter(({ name, owners }) => !parents.has(name) && owners.every((owner) => owner === "Account"));
  const drawn = models.filter((model) => !listed.includes(model));
  const lists = [
    { id: "business", title: "about one business", owner: "Account", models: listed.filter(({ owners, aboutOneBusiness }) => owners.length && aboutOneBusiness) },
    { id: "whole", title: "of the account", owner: "Account", models: listed.filter(({ owners, aboutOneBusiness }) => owners.length && !aboutOneBusiness) },
    { id: "install", title: "of the whole install", owner: null, models: listed.filter(({ owners }) => !owners.length) },
  ].filter((list) => list.models.length);
  return [
    "flowchart LR",
    ...lists.map(({ id, title, models: rows }) => listNode(id, title, rows)),
    ...lists.filter(({ owner }) => owner).map(({ id, owner }) => `  ${owner} --> ${id}`),
    ...drawn.flatMap(({ name, owners }) => (owners.length ? owners.map((owner) => `  ${owner} --> ${name}`) : [`  ${name}`])),
  ].join("\n");
}

export function readSubjects(root) {
  return readdirSync(path.join(root, MODELS_FOLDER)).sort().map((file) => {
    if (!SUBJECTS[file]) throw new Error(`Name the subject of ${file} in scripts/diagrams.mjs`);
    return { file: `${MODELS_FOLDER}/${file}`, title: SUBJECTS[file], models: readModels(readFileSync(path.join(root, MODELS_FOLDER, file), "utf8")) };
  });
}

export function everyModel(root) {
  return [...readModels(readFileSync(path.join(root, BASE_FILE), "utf8")), ...readSubjects(root).flatMap(({ models }) => models)];
}

export function renderData(root) {
  return readSubjects(root)
    .map(({ file, title, models }) => `### ${title}\n\n[\`${file}\`](../${file}), ${models.length} tables.\n\n\`\`\`mermaid\n${dataDiagram(models)}\n\`\`\`\n`)
    .join("\n");
}

export function section(page, title) {
  const start = page.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`The page has no section "${title}"`);
  const end = page.indexOf("\n## ", start + 1);
  return page.slice(start + 1, end < 0 ? undefined : end + 1);
}

export function mermaidOf(text) {
  return [...text.matchAll(/```mermaid\n([\s\S]*?)\n```/g)].map((match) => match[1]);
}
