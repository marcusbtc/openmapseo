import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { dataDiagram, everyModel, mermaidOf, readModels, renderData, section } from "../../scripts/diagrams.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE = path.join(ROOT, "docs/diagrams.md");
const FIRST_DRAWING = "\n### ";
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const page = readFileSync(PAGE, "utf8");
const written = section(page, "Data");
const handWritten = written.slice(0, written.indexOf(FIRST_DRAWING) + 1);
if (process.env.DIAGRAMS === "write") writeFileSync(PAGE, page.replace(written, () => handWritten + renderData(ROOT)));

const WHEN: Record<string, string> = {
  "7 * * * *": "hourly at :07",
  "5 */2 * * *": "every 2 hours at :05",
  "30 12 * * *": "every day at 12:30 UTC",
  "*/5 * * * *": "every 5 minutes",
  "17 * * * *": "hourly at :17",
};

function agendaTimes(): Map<string, string> {
  return new Map([...read("docker/agenda.sh").matchAll(/^(\S+ \S+ \S+ \S+ \S+) \$\(chamar ([\w-]+)\)$/gm)].map(([, time, route]) => [route!, time!]));
}

function calledByRoute(route: string): string[] {
  const code = read(`src/app/api/cron/${route}/route.ts`);
  const imported = [...code.matchAll(/^import \{ ([^}]+) \} from "([^"]+)";$/gm)].filter(([, , from]) => !from!.startsWith("@/platform/cron/"));
  return imported.flatMap(([, names]) => names!.split(",").map((name) => name.trim())).sort();
}

function drawnRoutes(): Map<string, { time: string; calls: string[] }> {
  const [drawing] = mermaidOf(section(page, "Scheduled work"));
  const boxes = [...drawing!.matchAll(/^ {2}(\w+)\["<b>([\w-]+)<\/b><br\/>([^"]+)"\]$/gm)];
  return new Map(boxes.map(([, id, route, time]) => [route!, { time: time!, calls: [...drawing!.matchAll(new RegExp(`^ {2}${id} --> (\\w+)`, "gm"))].map(([, name]) => name!).sort() }]));
}

const namesIn = (drawing: string) => [
  ...[...drawing.matchAll(/\w+(?:\[\(|\[)"([^"]+)"/g)].map(([, name]) => name!),
  ...[...drawing.matchAll(/^ {2}(?:actor|participant) \w+ as (.+)$/gm)].map(([, name]) => name!.replaceAll("<br/>", "")),
];

describe("docs/diagrams.md", () => {
  it("draws every table with its owners, as the schema has them", () => {
    const now = section(readFileSync(PAGE, "utf8"), "Data");
    assert.equal(now.slice(handWritten.length), renderData(ROOT), "Run: DIAGRAMS=write npm test -- src/platform/diagrams.test.ts");
  });

  it("names every table", () => {
    const drawn = section(readFileSync(PAGE, "utf8"), "Data");
    assert.deepEqual(everyModel(ROOT).filter(({ name }) => !new RegExp(`\\b${name}\\b`).test(drawn)), []);
  });

  it("draws every scheduled route at its time, with the functions that it calls", () => {
    const times = agendaTimes();
    assert.deepEqual([...times.keys()].sort(), readdirSync(path.join(ROOT, "src/app/api/cron")).sort());
    const expected = [...times].map(([route, time]) => [route, { time: WHEN[time] ?? `an unnamed time: ${time}`, calls: calledByRoute(route) }]);
    assert.deepEqual(Object.fromEntries(drawnRoutes()), Object.fromEntries(expected));
  });

  it("says where each part of the system and of a paid read is", () => {
    for (const title of ["System", "A paid read"]) {
      const text = section(page, title);
      const parts = [...text.matchAll(/^\| ([^|]+) \| .*\]\(\.\.\//gm)].map(([, name]) => name!);
      const names = namesIn(mermaidOf(text)[0]!).filter((name) => name !== "Your server");
      assert.deepEqual(parts.sort(), names.sort(), title);
    }
  });

  it("points only at files that exist", () => {
    const linked = [...page.matchAll(/\]\(\.\.\/([^)#]*)/g)].map(([, file]) => file!);
    const quoted = [...page.matchAll(/`(src\/[\w./-]+\.tsx?)`/g)].map(([, file]) => file!);
    assert.deepEqual([...linked, ...quoted].filter((file) => !existsSync(path.join(ROOT, file))), []);
  });
});

describe("the drawing of a table", () => {
  const table = (name: string, fields: string) => `model ${name} {\n  id String @id\n${fields}\n}\n`;
  const owner = (name: string) => `  ${name.toLowerCase()} ${name} @relation(fields: [${name.toLowerCase()}Id], references: [id])`;

  it("lists the plain tables of the account and draws the others", () => {
    const models = readModels([table("Note", owner("Account")), table("Rank", `  profileId String\n${owner("Account")}`), table("Slot", ""), table("Plan", owner("Account")), table("Step", owner("Plan"))].join("\n"));
    assert.deepEqual(dataDiagram(models).split("\n").slice(1), [
      '  business["<b>about one business</b><br/>Rank"]',
      '  whole["<b>of the account</b><br/>Note"]',
      '  install["<b>of the whole install</b><br/>Slot"]',
      "  Account --> business",
      "  Account --> whole",
      "  Account --> Plan",
      "  Plan --> Step",
    ]);
  });
});
