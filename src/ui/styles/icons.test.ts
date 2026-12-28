import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const publicWebsite = ["src/features/site/", "src/demo/"];
const sizes = [16, 20, 24];
const filledShape = "{0}";

const screens = globSync("src/**/*.tsx", { cwd: root })
  .map((file) => file.split("\\").join("/"))
  .filter((file) => !file.includes(".test.") && !publicWebsite.some((folder) => file.startsWith(folder)))
  .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));

function iconTags(text: string): { name: string; props: string }[] {
  const imported = [...text.matchAll(/import \{([^}]*)\} from "lucide-react"/g)].flatMap((match) => match[1].split(",").map((name) => name.trim().split(" as ").at(-1)!));
  const names = new Set([...imported, "Icon", "Arrow", "Glyph"].filter((name) => /^[A-Z]\w*$/.test(name)));
  return [...text.matchAll(/<([A-Z]\w*)((?:\s[^<>]*?)?)\/>/g)].filter((match) => names.has(match[1])).map((match) => ({ name: match[1], props: match[2] }));
}

describe("icons", () => {
  it("an icon is 16px beside text, 20px alone or in a menu, and 24px in an empty space", () => {
    const wrong = screens.flatMap(({ file, text }) =>
      iconTags(text).flatMap(({ name, props }) => {
        const size = /\bsize=\{(\d+)\}/.exec(props)?.[1];
        return size && !sizes.includes(Number(size)) ? [`${file} <${name} size={${size}}`] : [];
      }),
    );
    assert.deepEqual(wrong, []);
  });

  it("the stylesheet sets the line of an icon from its size, so a screen never does", () => {
    const wrong = screens.flatMap(({ file, text }) =>
      iconTags(text).flatMap(({ name, props }) => {
        const line = /\bstrokeWidth=(\{[^}]*\}|"[^"]*")/.exec(props)?.[1];
        return line && line !== filledShape ? [`${file} <${name} strokeWidth=${line}`] : [];
      }),
    );
    assert.deepEqual(wrong, []);
  });
});
