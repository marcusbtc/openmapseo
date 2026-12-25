import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { scheduleOf, type PostSchedule } from "./model";

const ACCOUNT = /^[a-z0-9]{8,40}$/i;

export type ScheduleReading =
  | { ok: true; schedule: PostSchedule }
  | { ok: false; error: "ausente" | "ilegivel" | "conta" };

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export function dirPosts(): string {
  return path.join(process.cwd(), "dados", "posts");
}

export async function readScheduleFrom(dir: string, accountId: string): Promise<ScheduleReading> {
  if (!ACCOUNT.test(accountId)) return { ok: false, error: "conta" };
  try {
    const text = await readFile(path.join(dir, `${accountId}.json`), "utf8");
    const raw: unknown = JSON.parse(text);
    const schedule = scheduleOf(raw);
    return schedule ? { ok: true, schedule } : { ok: false, error: "ilegivel" };
  } catch (error) {
    if (isEnoent(error)) return { ok: false, error: "ausente" };
    return { ok: false, error: "ilegivel" };
  }
}

export async function storeScheduleIn(dir: string, accountId: string, schedule: PostSchedule): Promise<void> {
  if (!ACCOUNT.test(accountId)) throw new Error("Invalid account.");
  const clean = scheduleOf(schedule);
  if (!clean) throw new Error("Invalid schedule.");
  await mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.${accountId}.${randomBytes(4).toString("hex")}.tmp`);
  await writeFile(temp, `${JSON.stringify(clean)}\n`, "utf8");
  await rename(temp, path.join(dir, `${accountId}.json`));
}
