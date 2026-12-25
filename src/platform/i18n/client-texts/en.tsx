"use client";

import type { ReactNode } from "react";

import { TextsProvider } from "./provider";
import messages from "../../../../messages/en.json";

export default function EnglishTexts({ children }: { children: ReactNode }) {
  return (
    <TextsProvider locale="en" messages={messages}>
      {children}
    </TextsProvider>
  );
}
