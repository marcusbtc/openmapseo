import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

type Scale = "space" | "text" | "radius";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const tokensFile = "src/ui/styles/tokens.css";

const offScaleValuesInUse: Record<Scale, readonly string[]> = {
  space: ["1px", "3px", "5px", "7px", "9px", "11px", "13px", "15px", "18px", "22px", "28px", "36px", "37px", "40px", "44px", "52px", "54px", "56px", "70px", "72px", "74px", "76px", "80px", "88px", "90px", "108px", "110px", "120px", "128px", "150px", "170px", "196px", "210px", "214px", "240px", "252px", "300px", "540px"],
  text: ["8px", "9px", "10px", "11px", "12.5px", "17px", "22px", "24px", "25px", "28px", "30px", "34px", "36px", "38px", "40px", "42px", "44px", "48px", "52px", "56px", "60px", "64px"],
  radius: ["2px", "3px", "4px", "5px", "11px", "13px", "14px", "20px"],
};

const iosNoZoomFieldFontSize = { file: "src/ui/styles/app.css", declaration: "font-size: 16px !important" };

const spaceProperty = /^(gap|row-gap|column-gap|padding(-(top|right|bottom|left|inline|block)(-(start|end))?)?|margin(-(top|right|bottom|left|inline|block)(-(start|end))?)?|inset(-(inline|block)(-(start|end))?)?|top|right|bottom|left)$/;
const radiusProperty = /^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const pxLength = /(?<![\w.#-])-?((\d+(?:\.\d+)?)px)\b/g;

function scaleOf(property: string): Scale | null {
  const name = property.toLowerCase();
  if (spaceProperty.test(name)) return "space";
  if (name === "font-size") return "text";
  if (radiusProperty.test(name)) return "radius";
  return null;
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

function tokenScales(): Record<Scale, Map<string, string>> {
  const scales: Record<Scale, Map<string, string>> = { space: new Map(), text: new Map(), radius: new Map() };
  const css = readFileSync(join(root, tokensFile), "utf8");
  for (const match of css.matchAll(/(--(space|text|radius)-[\w-]+)\s*:\s*(\d+(?:\.\d+)?px)\s*;/g)) {
    const [, name, scale, value] = match as unknown as [string, string, Scale, string];
    if (!scales[scale].has(value)) scales[scale].set(value, name);
  }
  return scales;
}

type Declaration = { property: string; value: string; line: number };

function declarations(css: string): Declaration[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const found: Declaration[] = [];
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const closing = (open: number) => {
    let depth = 0;
    for (let i = open; i < text.length; i += 1) {
      if (text[i] === "{") depth += 1;
      else if (text[i] === "}" && --depth === 0) return i;
    }
    return text.length;
  };
  const scan = (start: number, end: number, insideRule: boolean) => {
    let segment = start;
    let parens = 0;
    for (let i = start; i < end; i += 1) {
      const c = text[i];
      if (c === "(") parens += 1;
      else if (c === ")") parens -= 1;
      else if (c === "{" && parens === 0) {
        const prelude = text.slice(segment, i).trim();
        const close = closing(i);
        if (!/^@(-\w+-)?keyframes\b/i.test(prelude)) scan(i + 1, close, !prelude.startsWith("@") || insideRule);
        i = close;
        segment = i + 1;
      } else if ((c === ";" || c === "}") && parens === 0) {
        if (insideRule) record(segment, i);
        segment = i + 1;
      }
    }
    if (insideRule && segment < end) record(segment, end);
  };
  const record = (from: number, to: number) => {
    const raw = text.slice(from, to);
    const colon = raw.indexOf(":");
    if (colon < 0) return;
    const property = raw.slice(0, colon).trim();
    if (!/^-?[a-zA-Z][\w-]*$/.test(property)) return;
    found.push({ property, value: raw.slice(colon + 1).trim().replace(/\s+/g, " "), line: lineAt(from + raw.length - raw.trimStart().length) });
  };
  scan(0, text.length, false);
  return found;
}

function withoutUrls(value: string): string {
  return value.replace(/url\([^)]*\)/gi, "url()");
}

const scales = tokenScales();
const files = cssFiles(join(root, "src")).map((path) => relative(root, path).split("\\").join("/")).filter((file) => file !== tokensFile).sort();

describe("design tokens in CSS", () => {
  it("reads the spacing, text and radius scales from tokens.css", () => {
    assert.ok(scales.space.size >= 10 && scales.text.size >= 5 && scales.radius.size >= 5, `${tokensFile} lost its scales`);
  });

  it("finds the stylesheets to check", () => {
    assert.ok(files.length > 20, "no CSS files found under src");
  });

  it("spacing, font size and radius use a token when one has the exact value", () => {
    const problems: string[] = [];
    for (const file of files) {
      for (const { property, value, line } of declarations(readFileSync(join(root, file), "utf8"))) {
        const scale = scaleOf(property);
        if (!scale) continue;
        if (file === iosNoZoomFieldFontSize.file && `${property}: ${value}` === iosNoZoomFieldFontSize.declaration) continue;
        for (const [, length] of withoutUrls(value).matchAll(pxLength)) {
          if (Number.parseFloat(length) === 0) continue;
          const token = scales[scale].get(length);
          if (token) problems.push(`${file}:${line} uses ${property}: ${value}; use var(${token}) instead of ${length} (${tokensFile})`);
          else if (!offScaleValuesInUse[scale].includes(length)) problems.push(`${file}:${line} uses ${property}: ${value}; ${length} is not on the --${scale}-* scale, use the closest var(--${scale}-*) from ${tokensFile}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("the list of off-scale values holds no value that has a token", () => {
    for (const scale of Object.keys(offScaleValuesInUse) as Scale[]) {
      const covered = offScaleValuesInUse[scale].filter((length) => scales[scale].has(length));
      assert.deepEqual(covered, [], `remove ${covered.join(", ")} from offScaleValuesInUse.${scale} and use var(${covered.map((length) => scales[scale].get(length)).join(", var(")}) in CSS`);
    }
  });
});
