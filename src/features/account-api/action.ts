import { z } from "zod";

import type { AccountApiKey as AccountKey } from "@/generated/prisma/client";

import type { AccountScope } from "./scopes";

export type AccountContext = { accountId: string; key: AccountKey; locked: boolean };

export type Idempotency = "native" | "replay";

export type AccountAction = {
  name: string;
  description: string;
  scope: AccountScope | "any";
  method: "GET" | "POST";
  path: string;
  input: z.ZodObject;
  output: z.ZodType;
  idempotency?: Idempotency;
  destructive?: boolean;
  format?: "csv";
  image?: (data: unknown) => string | null;
  run: (context: AccountContext, args: Record<string, unknown>) => Promise<unknown>;
};

type Definition<O extends z.ZodType> = Omit<AccountAction, "output" | "run"> & {
  output: O;
  run: (context: AccountContext, args: Record<string, unknown>) => Promise<z.input<O>>;
};

export function defineAction<O extends z.ZodType>(definition: Definition<O>): AccountAction {
  return { ...definition, input: definition.input.strict() };
}
