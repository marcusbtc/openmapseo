import { createTranslator, type Messages } from "next-intl";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import type { ReportLanguage } from "./monthly/report-period";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

const MESSAGES: Record<ReportLanguage, unknown> = { "pt-BR": ptBR, en, es };

export function reportTranslator(language: ReportLanguage): Translate {
  const t = createTranslator({ locale: language, messages: MESSAGES[language] as Messages, namespace: "clientReport" });
  return (key, values) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
}
