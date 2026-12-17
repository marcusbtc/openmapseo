import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const ACCOUNT = /^[a-z0-9]{8,40}$/i;
const POST_ID = /^[a-z0-9][a-z0-9-]{1,39}$/;

export type Publication = { at: string; googleName: string };
export type Publications = Record<string, Publication>;

function fileOf(dir: string, accountId: string): string {
  if (!ACCOUNT.test(accountId)) throw new Error("Invalid account.");
  return path.join(dir, `${accountId}.published.json`);
}

function publicationsOf(raw: unknown): Publications {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const clean: Publications = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!POST_ID.test(id) || typeof value !== "object" || value === null) continue;
    const { at, googleName } = value as Record<string, unknown>;
    if (typeof at === "string" && typeof googleName === "string") clean[id] = { at, googleName };
  }
  return clean;
}

export async function readPublications(dir: string, accountId: string): Promise<Publications> {
  try {
    return publicationsOf(JSON.parse(await readFile(fileOf(dir, accountId), "utf8")));
  } catch {
    return {};
  }
}

async function store(dir: string, accountId: string, publications: Publications): Promise<void> {
  const file = fileOf(dir, accountId);
  await mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.${accountId}.published.${randomBytes(4).toString("hex")}.tmp`);
  await writeFile(temp, `${JSON.stringify(publications)}\n`, "utf8");
  await rename(temp, file);
}

export async function recordPublication(dir: string, accountId: string, postId: string, publication: Publication): Promise<void> {
  if (!POST_ID.test(postId)) throw new Error("Invalid post.");
  await store(dir, accountId, { ...(await readPublications(dir, accountId)), [postId]: publication });
}

export async function forgetPublication(dir: string, accountId: string, postId: string): Promise<void> {
  const current = await readPublications(dir, accountId);
  if (!(postId in current)) return;
  const { [postId]: _removed, ...rest } = current;
  await store(dir, accountId, rest);
}
