"use client";

import { Crash } from "@/ui/state/crash";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <Crash error={error} retry={retry} home="/app" />;
}
