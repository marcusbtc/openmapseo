import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { ESLint } from "eslint";

const root = path.resolve(import.meta.dirname, "../../..");
const eslint = new ESLint({ cwd: root });

async function reported(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, "src/features/insights/example.tsx") });
  assert.deepEqual(result!.messages.filter((message) => message.fatal), []);
  return result!.messages.filter((message) => message.ruleId === "local/answers").map((message) => message.messageId ?? "");
}

describe("every action answers the person", () => {
  it("refuses the React hooks that crash the screen when the connection drops", async () => {
    assert.deepEqual(await reported(`import { useTransition } from "react"; export const useIt = () => useTransition();`), ["hook"]);
    assert.deepEqual(await reported(`import { useActionState } from "react"; export const useIt = () => useActionState(async () => 1, 0);`), ["hook"]);
  });

  it("refuses a form that calls an action directly", async () => {
    assert.deepEqual(await reported(`import { save } from "./actions"; export const Screen = () => <form action={save} />;`), ["form"]);
  });

  it("refuses a send button that looks the same while it works", async () => {
    assert.deepEqual(await reported(`import { ActionForm } from "@/ui/state/action-form"; import { save } from "./actions"; export const Screen = () => <ActionForm action={save}><button type="submit">Save</button></ActionForm>;`), ["button"]);
  });

  it("accepts the shared form, the shared hook and a search form", async () => {
    assert.deepEqual(await reported(`import { ActionForm, PendingButton } from "@/ui/state/action-form"; import { save } from "./actions"; export const Screen = () => <ActionForm action={save}><PendingButton>Save</PendingButton></ActionForm>;`), []);
    assert.deepEqual(await reported(`import { useAnswer } from "@/ui/state/use-work"; import { save } from "./actions"; export function Screen() { const [, send, pending] = useAnswer(save, null); return <form action={send}><button type="submit" disabled={pending}>Save</button></form>; }`), []);
    assert.deepEqual(await reported(`export const Screen = () => <form method="get" action={"/app"}><button type="submit">Find</button></form>;`), []);
  });
});
