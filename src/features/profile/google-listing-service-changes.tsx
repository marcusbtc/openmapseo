"use client";

import { useLocale, useTranslations } from "next-intl";

import { serviceChanges, type GoogleService, type ServiceChange, type ServicePrice } from "@/platform/google-business/listing";

function priceText(p: ServicePrice, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: p.currency }).format(p.value);
  } catch {
    return `${p.currency} ${p.value}`;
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
          <dd className="oml-p">{service.name}</dd>
          <dt className="oml-s">{t("description")}</dt>
          <dd className="oml-p profile-desc">{service.description || t("empty")}</dd>
          {service.price ? (
            <>
              <dt className="oml-s">{t("servicePrice")}</dt>
              <dd className="oml-p">{priceText(service.price, locale)}</dd>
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
  const name = change.after?.name ?? change.before?.name ?? "";
  return (
    <li className="oml-col" data-service-change={change.type}>
      <p className="oml-h3">{t(`serviceChange.${change.type}`, { name })}</p>
      <div className="oml-g2 fg-compare">
        <Side service={change.before} label={t("before")} absent={t("serviceNotOnGoogle")} fresh={false} />
        <Side service={change.after} label={t("after")} absent={t("serviceLeavesGoogle")} fresh />
      </div>
    </li>
  );
}

export function ServiceChanges({ before, after }: { before: readonly GoogleService[]; after: readonly GoogleService[] }) {
  const t = useTranslations("app.fichaGoogle");
  const { changes, unchanged } = serviceChanges(before, after);
  return (
    <div className="oml-col fg-services" data-listing-service-changes="">
      <ul className="oml-col fg-changes">
        {changes.map((c, n) => (
          <Change key={`${c.type}-${n}`} change={c} />
        ))}
      </ul>
      {unchanged ? <p className="oml-s">{t("servicesUnchanged", { n: unchanged })}</p> : null}
    </div>
  );
}
