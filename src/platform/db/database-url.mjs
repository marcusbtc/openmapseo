import path from "node:path";

export function databaseUrl(options = {}) {
  const env = options.env ?? process.env;
  const requested = env.DATABASE_URL?.trim();
  if (requested) return requested;
  return fileUrl(path.join(options.directory ?? "dados", "app.db"));
}

export function providerOf(url) {
  if (/^postgres(ql)?:\/\//i.test(url)) return "postgresql";
  if (url.startsWith("file:")) return "sqlite";
  return null;
}

export function schemaProvider(schema) {
  return schema.match(/provider\s*=\s*"(sqlite|postgresql)"/)?.[1] ?? null;
}

export function sqliteFileFromUrl(url) {
  if (!url.startsWith("file:")) return null;
  return url.slice("file:".length).split("?")[0];
}

function fileUrl(filePath) {
  const normalized = filePath.split(path.sep).join("/");
  if (path.isAbsolute(filePath)) return `file:${normalized}`;
  return `file:./${normalized}`;
}
