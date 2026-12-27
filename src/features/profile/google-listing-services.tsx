"use client";

import { useTranslations } from "next-intl";

import { SERVICE_DESCRIPTION_MAX, SERVICE_NAME_MAX, type GoogleService } from "@/platform/google-business/listing";

import type { Fields } from "./google-listing-fields";

export function ServicesFields({ fields, changes }: { fields: Extract<Fields, { part: "servicos" }>; changes: (c: Fields) => void }) {
  const t = useTranslations("app.fichaGoogle");
  const list = fields.services;
  const swap = (n: number, s: Partial<GoogleService>) => changes({ ...fields, services: list.map((x, k) => (k === n ? { ...x, ...s } : x)) });

  return (
    <div className="oml-col fg-services">
      <p className="oml-s">{t("servicesHint")}</p>
      {list.map((s, n) => (
        <div key={n} className="oml-col fg-service" data-service="">
          <div className="oml-row fg-service-top">
            <input
              className="oml-in fg-service-name"
              required
              maxLength={SERVICE_NAME_MAX}
              aria-label={t("serviceName")}
              placeholder={t("serviceName")}
              value={s.name}
              onChange={(e) => swap(n, { name: e.target.value })}
            />
            <button type="button" className="oml-btn3 oml-sm" onClick={() => changes({ ...fields, services: list.filter((_, k) => k !== n) })}>
              {t("removeService")}
            </button>
          </div>
          <textarea
            className="oml-in"
            rows={2}
            maxLength={SERVICE_DESCRIPTION_MAX}
            aria-label={t("serviceDescription")}
            placeholder={t("serviceDescription")}
            value={s.description}
            onChange={(e) => swap(n, { description: e.target.value })}
          />
        </div>
      ))}
      <button type="button" className="oml-btn2 oml-sm fg-more" onClick={() => changes({ ...fields, services: [...list, { name: "", description: "" }] })}>
        {t("addService")}
      </button>
    </div>
  );
}
