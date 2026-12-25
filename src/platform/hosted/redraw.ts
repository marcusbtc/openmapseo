import "server-only";

import { refresh } from "next/cache";

export function redrawScreen(): void {
  try {
    refresh();
  } catch {
    return;
  }
}
