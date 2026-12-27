"use client";

import type { ReactNode } from "react";

import { TextsProvider } from "./provider";
import messages from "../../../../messages/es.json";

export default function SpanishTexts({ children }: { children: ReactNode }) {
  return (
    <TextsProvider locale="es" messages={messages}>
      {children}
    </TextsProvider>
  );
}
