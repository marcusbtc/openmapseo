import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { agendaDe, type Agenda } from "./model";

const ACCOUNT = /^[a-z0-9]{8,40}$/i;

export type ScheduleReading =
  | { ok: true; agenda: Agenda }
  | { ok: false; erro: "ausente" | "ilegivel" | "conta" };

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export function dirPosts(): string {
  return path.join(process.cwd(), "dados", "posts");
}

export async function readScheduleFrom(dir: string, accountId: string): Promise<ScheduleReading> {
  if (!ACCOUNT.test(accountId)) return { ok: false, erro: "conta" };
  try {
    const text = await readFile(path.join(dir, `${accountId}.json`), "utf8");
    const raw: unknown = JSON.parse(text);
    const agenda = agendaDe(raw);
    return agenda ? { ok: true, agenda } : { ok: false, erro: "ilegivel" };
  } catch (error) {
    if (isEnoent(error)) return { ok: false, erro: "ausente" };
    return { ok: false, erro: "ilegivel" };
  }
}

export async function storeScheduleIn(dir: string, accountId: string, agenda: Agenda): Promise<void> {
  if (!ACCOUNT.test(accountId)) throw new Error("Invalid account.");
  const clean = agendaDe(agenda);
  if (!clean) throw new Error("Invalid agenda.");
  await mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.${accountId}.${randomBytes(4).toString("hex")}.tmp`);
  await writeFile(temp, `${JSON.stringify(clean)}\n`, "utf8");
  await rename(temp, path.join(dir, `${accountId}.json`));
}
