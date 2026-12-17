import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";

import { analyzeState, EMPTY_STATE, type State } from "./machine";

export function accountReviewsRoot(): string {
  return path.join(process.cwd(), "dados", "avaliacoes");
}

function fileOf(root: string, accountId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(accountId)) throw new Error("conta");
  return path.join(root, `${accountId}.json`);
}

export async function readFrom(root: string, accountId: string): Promise<State> {
  try {
    const text = await readFile(fileOf(root, accountId), "utf8");
    return analyzeState(JSON.parse(text) as unknown);
  } catch (e) {
    if (e instanceof Error && e.message === "conta") throw e;
    return EMPTY_STATE;
  }
}

export async function store(root: string, accountId: string, state: State): Promise<void> {
  const destination = fileOf(root, accountId);
  await mkdir(root, { recursive: true });
  const temporary = `${destination}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temporary, JSON.stringify(state), "utf8");
  await rename(temporary, destination);
}

const queues = new Map<string, Promise<unknown>>();

export async function update(
  root: string,
  accountId: string,
  change: (state: State) => State,
): Promise<State> {
  const key = fileOf(root, accountId);
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(async () => {
    const state = await readFrom(root, accountId);
    const next = change(state);
    await store(root, accountId, next);
    return next;
  });
  queues.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}
