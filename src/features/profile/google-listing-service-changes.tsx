"use client";

import { useLocale, useTranslations } from "next-intl";

import { serviceChanges, type GoogleService, type ServiceChange, type ServicePrice } from "@/platform/google-business/listing";

function priceText(p: ServicePrice, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: p.moeda }).format(p.valor);
  } catch {
    return `${p.moeda} ${p.valor}`;
  }
}

function Side({ service, label, absent, fresh }: { service: GoogleService | null; label: string; absent: string; fresh: boolean }) {
  const t = useTranslations("app.fichaGoogle");
  const locale = useLocale();
  return (
    <div className={fresh ? "oml-col fg-side fg-side--new" : "oml-col fg-side"}>
      <p className="oml-k">{label}</p>
      {service ? (
        <dl className="oml-col">
          <dt className="oml-s">{t("serviceName")}</dt>
          <dd className="oml-p">{service.nome}</dd>
          <dt className="oml-s">{t("description")}</dt>
          <dd className="oml-p profile-desc">{service.descricao || t("empty")}</dd>
          {service.preco ? (
            <>
              <dt className="oml-s">{t("servicePrice")}</dt>
              <dd className="oml-p">{priceText(service.preco, locale)}</dd>
            </>
          ) : null}
        </dl>
      ) : (
        <p className="oml-s">{absent}</p>
      )}
    </div>
  );
}

function Change({ change }: { change: ServiceChange }) {
  const t = useTranslations("app.fichaGoogle");
  const name = change.depois?.nome ?? change.antes?.nome ?? "";
  return (
    <li className="oml-col" data-service-change={change.tipo}>
      <p className="oml-h3">{t(`serviceChange.${change.tipo}`, { name })}</p>
      <div className="oml-g2 fg-compare">
        <Side service={change.antes} label={t("before")} absent={t("serviceNotOnGoogle")} fresh={false} />
        <Side service={change.depois} label={t("after")} absent={t("serviceLeavesGoogle")} fresh />
      </div>
    </li>
  );
}

export function ServiceChanges({ before, after }: { before: readonly GoogleService[]; after: readonly GoogleService[] }) {
  const t = useTranslations("app.fichaGoogle");
  const { mudancas, iguais } = serviceChanges(before, after);
  return (
    <div className="oml-col fg-services" data-listing-service-changes="">
      <ul className="oml-col fg-changes">
        {mudancas.map((c, n) => (
          <Change key={`${c.tipo}-${n}`} change={c} />
        ))}
      </ul>
      {iguais ? <p className="oml-s">{t("servicesUnchanged", { n: iguais })}</p> : null}
    </div>
  );
}
