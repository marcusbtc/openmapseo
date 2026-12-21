import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

import ts from "typescript";

import { ALLOWED_COMMENT } from "./allowed-comments.mjs";

const IGNORED = /^(?:src\/generated|\.agents\/plugins)\//;

function cssComments(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      i = j;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (!/^\/\*!.*(@license|Copyright|SPDX-License-Identifier)/s.test(text.slice(i, end < 0 ? text.length : end))) found.push(i);
      i = end < 0 ? text.length : end + 1;
    }
  }
  return found;
}

function prismaComments(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      found.push(i);
      const end = text.indexOf("\n", i);
      i = end < 0 ? text.length : end;
    }
  }
  return found;
}

function hashComments(text) {
  const found = [];
  let offset = 0;
  text.split("\n").forEach((line, index) => {
    const shebang = index === 0 && line.startsWith("#!");
    if (/^\s*#/.test(line) && !shebang && !/^\s*#\s*(syntax|escape|check)=/.test(line)) found.push(offset);
    offset += line.length + 1;
  });
  return found;
}

function htmlComments(text) {
  const found = [...text.matchAll(/<!--/g)].map((m) => m.index);
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    const start = m.index + m[0].indexOf(">") + 1;
    found.push(...cssComments(m[1]).map((i) => start + i));
  }
  return found;
}

function scriptComments(code, offset) {
  const found = new Set();
  const visit = (node) => {
    for (const range of [...(ts.getLeadingCommentRanges(code, node.pos) ?? []), ...(ts.getTrailingCommentRanges(code, node.end) ?? [])]) {
      const body = code.slice(range.pos + 2, range.kind === ts.SyntaxKind.MultiLineCommentTrivia ? range.end - 2 : range.end);
      if (!ALLOWED_COMMENT.test(body)) found.add(offset + range.pos);
    }
    for (const child of node.getChildren()) visit(child);
  };
  visit(ts.createSourceFile("block.ts", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS));
  return [...found];
}

function astroComments(text) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const found = frontmatter ? scriptComments(frontmatter[1], text.indexOf(frontmatter[1])) : [];
  const template = frontmatter ? frontmatter.index + frontmatter[0].length : 0;
  for (const m of text.slice(template).matchAll(/<script\b(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
    found.push(...scriptComments(m[1], template + m.index + m[0].indexOf(">") + 1));
  }
  found.push(...[...text.slice(template).matchAll(/\{\s*\/[*/]/g)].map((m) => template + m.index));
  return [...found, ...htmlComments(text.slice(template)).map((i) => template + i)];
}

function checkerFor(file) {
  if (/\.astro$/.test(file)) return astroComments;
  if (/\.css$/.test(file)) return cssComments;
  if (/\.prisma$/.test(file)) return prismaComments;
  if (/\.(html|svg)$/.test(file)) return htmlComments;
  if (/(\.(ya?ml|sh)|Dockerfile|\.gitignore|\.dockerignore|\.publico-ignorar)$/.test(file)) return hashComments;
  return null;
}

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);
const problems = [];
for (const file of files) {
  if (IGNORED.test(file) || !existsSync(file)) continue;
  const check = checkerFor(file);
  if (!check) continue;
  const text = readFileSync(file, "utf8");
  for (const index of check(text)) {
    const line = text.slice(0, index).split("\n").length;
    problems.push(`${file}:${line}`);
  }
}

if (problems.length > 0) {
  console.error("Code comments are not allowed:");
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
