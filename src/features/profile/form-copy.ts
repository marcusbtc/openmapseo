import type { Translate } from "@/features/health/types";

import type { FormTexts } from "./form";

export function profileFormTexts(t: Translate, alreadyHasProfile: boolean): FormTexts {
  return {
    title: t(alreadyHasProfile ? "formTitleAnother" : "formTitleNew"),
    lede: t("formLede"),
    name: t("fieldName"),
    city: t("fieldCity"),
    cityPlaceholder: t("fieldCityPlaceholder"),
    link: t("fieldLink"),
    connect: t("connect"),
    lookingUp: t("connecting"),
    connectedOk: t("connectedOk"),
    errorEmpty: t("errorEmpty"),
    errorLink: t("errorLink"),
    errorBalance: t("errorBalance"),
    errorGeneric: t("errorGeneric"),
    lookupNotice: t("warnLookup"),
  };
}
