#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, renameSync, watch, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const LOCALES = ["en", "pt-BR", "es"];

const isGroup = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

function merged(base, extra, onRepeat, prefix = "") {
  const output = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const name = prefix + key;
    if (key in base && isGroup(value) && isGroup(base[key])) output[key] = merged(base[key], value, onRepeat, `${name}.`);
    else {
      if (key in base) onRepeat(name);
      output[key] = value;
    }
  }
  return output;
}

function localeTexts(folder, locale) {
  const files = readdirSync(path.join(folder, locale)).filter((name) => name.endsWith(".json")).sort();
  const texts = files.reduce((found, file) => {
    const onRepeat = (key) => {
      throw new Error(`messages/${locale}/${file} repeats the text "${key}" of another file in messages/${locale}/`);
    };
    return merged(found, readJson(path.join(folder, locale, file)), onRepeat);
  }, {});
  const local = path.join(folder, "local", `${locale}.json`);
  return existsSync(local) ? merged(texts, readJson(local), () => {}) : texts;
}

export function buildMessages(root) {
  const folder = path.join(root, "messages");
  for (const locale of LOCALES) {
    const target = path.join(folder, `${locale}.json`);
    const text = `${JSON.stringify(localeTexts(folder, locale), null, 2)}\n`;
    if (existsSync(target) && readFileSync(target, "utf8") === text) continue;
    const partial = `${target}.${process.pid}`;
    writeFileSync(partial, text);
    renameSync(partial, target);
  }
}

export function watchMessages(root) {
  let waiting;
  const rebuild = () => {
    try {
      buildMessages(root);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  };
  for (const locale of LOCALES) {
    watch(path.join(root, "messages", locale), { persistent: false }, () => {
      clearTimeout(waiting);
      waiting = setTimeout(rebuild, 50);
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) buildMessages(path.resolve(import.meta.dirname, ".."));
