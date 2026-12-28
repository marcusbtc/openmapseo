import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { declarations, type Declaration } from "./declarations";

const root = fileURLToPath(new URL("../../../", import.meta.url));

const shadowOwner = "src/ui/styles/oml/page.css";
const buttonStyles = "src/ui/styles/oml/controls.css";
const ownPalette = ["src/features/access/", "src/features/mcp-widgets/", "src/features/present/", "src/features/reports/shared-report/", "src/features/grid/share/", "src/features/clients/panel.css"];

const publicWebsite = "src/features/site/";

const files = globSync("src/**/*.css", { cwd: root })
  .map((file) => file.split("\\").join("/"))
  .filter((file) => !file.includes("generated") && !file.startsWith(publicWebsite) && file !== "src/ui/styles/tokens.css")
  .sort();

const spacing = /^(gap|row-gap|column-gap|(padding|margin)(-(top|right|bottom|left|inline|block)(-(start|end))?)?)$/;
const radius = /^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$/;
const edge = /^border(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/;
const pixels = /(?<![\w.#-])-?(\d+(?:\.\d+)?)px\b/g;

const opticalNudge = [1];
const barAndMarkRadius = [2, 3, 4];
const lineWidths: Record<string, readonly number[]> = { solid: [1, 1.5, 2, 3, 4], dashed: [1.5], dotted: [3] };

const lengths = (value: string) => [...value.replace(/(calc|clamp|min|max|url)\((?:[^()]|\([^()]*\))*\)/g, "").matchAll(pixels)].map((match) => Number(match[1])).filter(Boolean);

function layersOf(value: string): string[] {
  const layers = [""];
  let depth = 0;
  for (const character of value) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) layers.push("");
    else layers[layers.length - 1] += character;
  }
  return layers.map((layer) => layer.trim());
}

function problems(find: (declaration: Declaration, file: string) => string | null): string[] {
  return files.flatMap((file) =>
    declarations(readFileSync(join(root, file), "utf8")).flatMap((declaration) => {
      const problem = find(declaration, file);
      return problem ? [`${file}:${declaration.line} ${declaration.property}: ${declaration.value} -> ${problem}`] : [];
    }),
  );
}

describe("one value for each role", () => {
  it("padding, margin and gap come from the scale", () => {
    assert.deepEqual(
      problems(({ property, value }) => (spacing.test(property) && lengths(value).some((length) => !opticalNudge.includes(length)) ? "use a --space token, or the --pad and --gap token of the surface" : null)),
      [],
    );
  });

  it("corners come from the scale, and only a bar or a mark under 5px is outside it", () => {
    assert.deepEqual(
      problems(({ property, value }) => (radius.test(property) && lengths(value).some((length) => !barAndMarkRadius.includes(length)) ? "use a --radius token" : null)),
      [],
    );
  });

  it("a line is 1px, an empty slot is dashed at 1.5px and a scale mark is dotted at 3px", () => {
    assert.deepEqual(
      problems(({ property, value }) => {
        const style = /\b(solid|dashed|dotted)\b/.exec(value)?.[1];
        if (!edge.test(property) || !style) return null;
        const wrong = lengths(value).filter((length) => !lineWidths[style]!.includes(length));
        return wrong.length ? `a ${style} line is ${lineWidths[style]!.join(" or ")}px wide` : null;
      }),
      [],
    );
  });

  it("a line on a light surface of the app takes its color from --oml-line", () => {
    assert.deepEqual(
      problems(({ property, value }, file) => (!ownPalette.some((path) => file.startsWith(path)) && /^border/.test(property) && /var\(--(mist|navy)-\d+\)/.test(value) ? "use --oml-line between things, --oml-line-2 around a control and --oml-line-3 for its hover" : null)),
      [],
    );
  });

  it("a raised surface takes a shared shadow, and other shadows are rings", () => {
    const shared = /^(none|var\(--oml-shadow-[a-z]+\))( !important)?$/;
    const ring = /^(inset )?0(px)? 0(px)? 0(px)? /;
    const edgeLine = /^inset -?\d+(px)? -?\d+(px)? 0(px)? /;
    assert.deepEqual(
      problems(({ property, value }, file) => {
        if (property !== "box-shadow" || file === shadowOwner || file === buttonStyles) return null;
        return layersOf(value).every((layer) => shared.test(layer) || ring.test(layer) || edgeLine.test(layer)) ? null : "use --oml-shadow-sm, -card, -hover, -pop or -pin";
      }),
      [],
    );
  });

  it("a label is normal text; only the first letter of a date may be made a capital", () => {
    const capitals = files.filter((file) => /(?<!::first-letter) \{[^}]*text-transform: uppercase/.test(readFileSync(join(root, file), "utf8")));
    assert.deepEqual(capitals, []);
  });

  it("the number font is for small figures in a row, a chart or code, never for a big number", () => {
    const big = /font-size: var\(--text-(2xl|3xl|4xl|title|title-small|display)\)/;
    const wrong = files.filter((file) => (readFileSync(join(root, file), "utf8").match(/\{[^{}]*\}/g) ?? []).some((rule) => rule.includes("var(--font-number)") && big.test(rule)));
    assert.deepEqual(wrong, []);
    const shared = readFileSync(join(root, "src/ui/styles/oml/page.css"), "utf8");
    assert.doesNotMatch(/\.oml-num \{[^}]*\}/.exec(shared)![0], /font-number/);
  });
});
