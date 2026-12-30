import { z } from "zod";

import type { Permission } from "@/platform/auth/roles";
import type { AccountApiKey as AccountKey } from "@/generated/prisma/client";

import type { AccountScope } from "@/platform/auth/agents/account-scopes";

export type WindowAnswer = { accepted: string } | "declined" | "unanswered";

export type AccountContext = { accountId: string; key: AccountKey; locked: boolean; approval?: WindowAnswer };

type Idempotency = "native" | "replay";

export type KeyPermission = Exclude<Permission, "escrever" | "verTodos">;

export const KEY_HOLDER_PERMISSION: KeyPermission = "gerirConta";

export type AccountAction = {
  name: string;
  description: string;
  scope: AccountScope | "any";
  permission: KeyPermission;
  method: "GET" | "POST";
  path: string;
  input: z.ZodObject;
  output: z.ZodType;
  idempotency?: Idempotency;
  destructive?: boolean;
  title?: string;
  openWorld?: boolean;
  open?: boolean;
  format?: "csv";
  image?: (data: unknown) => string | null;
  card?: (context: AccountContext, answer: unknown) => Promise<unknown>;
  run: (context: AccountContext, args: Record<string, unknown>) => Promise<unknown>;
};

type Definition<O extends z.ZodType> = Omit<AccountAction, "output" | "run" | "permission" | "method"> & {
  permission?: KeyPermission;
  method?: AccountAction["method"];
  output: O;
  run: (context: AccountContext, args: Record<string, unknown>) => Promise<z.input<O>>;
};

export function defineAction<O extends z.ZodType>(definition: Definition<O>): AccountAction {
  return {
    ...definition,
    permission: definition.permission ?? KEY_HOLDER_PERMISSION,
    method: definition.method ?? (definition.scope === "read" ? "GET" : "POST"),
    input: definition.input.strict(),
  };
}
