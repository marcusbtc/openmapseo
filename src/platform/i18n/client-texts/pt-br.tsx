"use client";

import type { ReactNode } from "react";

import { TextsProvider } from "./provider";
import messages from "../../../../messages/pt-BR.json";

export default function PortugueseTexts({ children }: { children: ReactNode }) {
  return (
    <TextsProvider locale="pt-BR" messages={messages}>
      {children}
    </TextsProvider>
  );
}
