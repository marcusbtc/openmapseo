import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export function readBaseSchema(root) {
  const folder = path.join(root, "prisma", "models");
  const models = readdirSync(folder).filter((name) => name.endsWith(".prisma")).sort().map((name) => path.join(folder, name));
  return [path.join(root, "prisma", "schema.base.prisma"), ...models].map((file) => readFileSync(file, "utf8").trimEnd()).join("\n\n") + "\n";
}
