"use client";

import { Crash } from "@/ui/state/crash";

import "@/ui/styles/oml.css";

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return <Crash error={error} retry={retry} home="/" />;
}
