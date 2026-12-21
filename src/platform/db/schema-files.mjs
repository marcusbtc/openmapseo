import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export function readSchemaSource(root) {
  const folder = path.join(root, "prisma/models");
  const models = readdirSync(folder).filter((file) => file.endsWith(".prisma")).sort();
  const files = [path.join(root, "prisma/schema.base.prisma"), ...models.map((file) => path.join(folder, file))];
  return files.map((file) => readFileSync(file, "utf8")).join("\n");
}
