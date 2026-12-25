import { READING_TTL_MIN } from "@/features/health/reading";
import { healthCredits } from "@/features/health/health";

import type { ReadTexts } from "./read-now";
import type { Translate } from "./types";

export function readTexts(t: Translate, balance: number, alreadyRead: boolean): ReadTexts {
  return {
    button: alreadyRead ? t("readAgain") : t("readNow"),
    cost: t("readCost", { credits: healthCredits() }),
    balance: t("balance", { balance }),
    readingNow: t("reading"),
    topUp: t("topUp"),
    done: t("readDone", { rating: "{rating}" }),
    repeated: t("readRepeated", { min: READING_TTL_MIN, rating: "{rating}" }),
    errorBalance: t("errorBalance", { balance: "{balance}" }),
    errorNoAccess: t("errorNoAccess"),
    errorApi: t("errorApi"),
    errorNotFound: t("errorNotFound"),
    errorOther: t("errorOther"),
    errorInvalid: t("errorInvalid"),
    errorNoProfile: t("errorNoProfile"),
  };
}
