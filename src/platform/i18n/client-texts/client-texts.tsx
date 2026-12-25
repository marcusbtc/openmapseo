"use client";

import dynamic from "next/dynamic";
import type { ComponentType, ReactNode } from "react";

import type { Locale } from "../locale";

const TEXTS: Record<Locale, ComponentType<{ children: ReactNode }>> = {
  en: dynamic(() => import("./en")),
  "pt-BR": dynamic(() => import("./pt-br")),
  es: dynamic(() => import("./es")),
};

export function ClientTexts({ locale, children }: { locale: Locale; children: ReactNode }) {
  const Texts = TEXTS[locale];
  return <Texts>{children}</Texts>;
}
