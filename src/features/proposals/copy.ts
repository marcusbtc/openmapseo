import { createTranslator, type Messages } from "next-intl";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import type { ProposalLanguage } from "./model";
import type { Translate } from "./pdf";

const MESSAGES: Record<ProposalLanguage, unknown> = { "pt-BR": ptBR, en, es };

export function proposalTranslator(language: ProposalLanguage): Translate {
  const t = createTranslator({ locale: language, messages: MESSAGES[language] as Messages, namespace: "proposal" });
  return (key, values) => (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
}
