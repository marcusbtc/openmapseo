"use client";

import { useTranslations } from "next-intl";

import { SERVICE_DESCRIPTION_MAX, SERVICE_NAME_MAX, type GoogleService } from "@/platform/google-business/listing";

import type { Fields } from "./google-listing-fields";

export function ServiceNames({ services: l }: { services: readonly GoogleService[] }) {
  const t = useTranslations("app.fichaGoogle");
  return l.length ? (
    <ul className="profile-chips">
      {l.map((s) => (
        <li key={s.nome} className="oml-chip profile-chip">
          {s.nome}
        </li>
      ))}
    </ul>
  ) : (
    <p className="oml-s">{t("empty")}</p>
  );
}

export function ServicesFields({ campos, changes }: { campos: Extract<Fields, { parte: "servicos" }>; changes: (c: Fields) => void }) {
  const t = useTranslations("app.fichaGoogle");
  const list = campos.servicos;
  const swap = (n: number, s: Partial<GoogleService>) => changes({ ...campos, servicos: list.map((x, k) => (k === n ? { ...x, ...s } : x)) });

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
              value={s.nome}
              onChange={(e) => swap(n, { nome: e.target.value })}
            />
            <button type="button" className="oml-btn3 oml-sm" onClick={() => changes({ ...campos, servicos: list.filter((_, k) => k !== n) })}>
              {t("removeService")}
            </button>
          </div>
          <textarea
            className="oml-in"
            rows={2}
            maxLength={SERVICE_DESCRIPTION_MAX}
            aria-label={t("serviceDescription")}
            placeholder={t("serviceDescription")}
            value={s.descricao}
            onChange={(e) => swap(n, { descricao: e.target.value })}
          />
        </div>
      ))}
      <button type="button" className="oml-btn2 oml-sm fg-more" onClick={() => changes({ ...campos, servicos: [...list, { nome: "", descricao: "" }] })}>
        {t("addService")}
      </button>
    </div>
  );
}
