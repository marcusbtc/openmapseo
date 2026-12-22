import { READING_TTL_MIN } from "@/features/health/reading";
import { healthCredits } from "@/features/health/health";

import type { ReadTexts } from "./read-now";
import type { Translate } from "./types";

export function readTexts(t: Translate, balance: number, alreadyRead: boolean): ReadTexts {
  return {
    botao: alreadyRead ? t("readAgain") : t("readNow"),
    custo: t("readCost", { credits: healthCredits() }),
    saldo: t("balance", { balance }),
    lendo: t("reading"),
    topUp: t("topUp"),
    feito: t("readDone", { rating: "{rating}" }),
    repetido: t("readRepeated", { min: READING_TTL_MIN, rating: "{rating}" }),
    erroSaldo: t("errorBalance", { balance: "{balance}" }),
    erroSemAcesso: t("errorNoAccess"),
    erroApi: t("errorApi"),
    erroNaoAchou: t("errorNotFound"),
    erroOutro: t("errorOther"),
    erroInvalido: t("errorInvalid"),
    erroSemPerfil: t("errorNoProfile"),
  };
}
