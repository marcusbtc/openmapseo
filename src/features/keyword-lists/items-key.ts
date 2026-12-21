import { createHash } from "node:crypto";

import { foldKey } from "@/features/keywords/types";

import type { KeywordItem } from "./model";

export function itemsKey(items: readonly KeywordItem[]): string {
  const keys = [...new Set(items.map((item) => foldKey(item.keyword)))].sort();
  return createHash("sha256").update(JSON.stringify(keys)).digest("hex").slice(0, 24);
}
