import type { Translate } from "@/features/health/types";

import type { FormTexts } from "./form";

export function profileFormTexts(t: Translate, alreadyHasProfile: boolean): FormTexts {
  return {
    titulo: t(alreadyHasProfile ? "formTitleAnother" : "formTitleNew"),
    lede: t("formLede"),
    nome: t("fieldName"),
    cidade: t("fieldCity"),
    cityPlaceholder: t("fieldCityPlaceholder"),
    link: t("fieldLink"),
    conectar: t("connect"),
    lookingUp: t("connecting"),
    connectedOk: t("connectedOk"),
    erroVazio: t("errorEmpty"),
    erroLink: t("errorLink"),
    erroSaldo: t("errorBalance"),
    erroGenerico: t("errorGeneric"),
    lookupNotice: t("warnLookup"),
  };
}
