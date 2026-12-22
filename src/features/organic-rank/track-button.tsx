"use client";

import { WhenBilling } from "@/features/billing/when-billing";
import { discounted, type Discount } from "@/features/billing/discount";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { trackRankAction, type TrackActionResult } from "@/features/organic-rank/actions";
import { DEVICES, clearKeywords, MAX_KEYWORDS, MAX_KEYWORD_LENGTH, PAISES, DEPTH, type Device, type Pais } from "@/features/organic-rank/read";
import { PURCHASE_PATH } from "@/features/billing/purchase";

function newKey(): string {
  return `p${crypto.randomUUID().replace(/-/g, "")}`;
}

type T = ReturnType<typeof useTranslations<"app.rankings">>;
type Notice = { tom: "ok" | "erro"; texto: string; saldo?: boolean };

function trackNotice(r: TrackActionResult, t: T): Notice {
  if (r.ok) {
    if (r.repetida) return { tom: "ok", texto: t("doneRepeated") };
    const base = t("done", { done: r.feitas, found: r.achadas, credits: r.charged, max: DEPTH });
    return { tom: "ok", texto: r.falharam > 0 ? `${base} ${t("donePartial", { failed: r.falharam })}` : base };
  }
  switch (r.codigo) {
    case "saldo":
      return { tom: "erro", texto: t("errorBalance", { balance: r.saldo, cost: r.custo }), saldo: true };
    case "confirmar":
      return { tom: "erro", texto: t("errorPrice", { cost: r.custo }) };
    case "sem_acesso":
      return { tom: "erro", texto: t("errorNoAccess") };
    case "sem_palavras":
      return { tom: "erro", texto: t("errorNoKeywords") };
    case "sem_perfil":
      return { tom: "erro", texto: t("errorNoProfile") };
    case "sem_site":
      return { tom: "erro", texto: t("errorNoSite") };
    case "perfil_mudou":
      return { tom: "erro", texto: t("errorProfileChanged") };
    case "invalido":
      return { tom: "erro", texto: t("errorInvalid") };
    default:
      return { tom: "erro", texto: t("errorApi") };
  }
}

export function TrackRank({
  perfilId,
  initialKeywords,
  initialCountry,
  initialDevice,
  unitPrice,
  discount = null,
  saldo: balance,
  configured,
  dominio: domain,
  empty,
}: {
  perfilId: string;
  initialKeywords: string[];
  initialCountry: Pais;
  initialDevice: Device;
  unitPrice: number;
  discount?: Discount | null;
  saldo: number;
  configured: boolean;
  dominio: string;
  empty?: string;
}) {
  const t = useTranslations("app.rankings");
  const [text, setText] = useState(initialKeywords.join("\n"));
  const [country, setCountry] = useState<Pais>(initialCountry);
  const [device, setDevice] = useState<Device>(initialDevice);
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);

  const keywords = clearKeywords(text.split("\n"));
  const cost = discounted(keywords.length * unitPrice, discount);
  const can = configured && keywords.length > 0 && !pending;

  function run() {
    if (!can) return;
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: TrackActionResult;
      try {
        r = await trackRankAction({ perfilId, palavras: keywords, pais: country, dispositivo: device, chave: used, confirmedCost: cost });
      } catch {
        setNotice({ tom: "erro", texto: t("errorApi") });
        return;
      }
      key.current = null;
      setNotice(trackNotice(r, t));
    });
  }

  return (
    <section className={empty ? "oml-empty" : "oml-card"} aria-label={t("formTitle")}>
      {empty ? <p className="oml-p">{empty}</p> : <h2 className="oml-h3">{t("formTitle")}</h2>}
      <div className="oml-form">
        {!configured ? (
          <p className="oml-notice" data-tone="warn" role="note">
            {t("errorNoAccess")}
          </p>
        ) : null}
        <label className="oml-lb">
          {t("keywordsLabel")}
          <textarea
            className="oml-in"
            rows={Math.min(MAX_KEYWORDS, Math.max(3, keywords.length + 1))}
            maxLength={(MAX_KEYWORD_LENGTH + 1) * MAX_KEYWORDS * 2}
            placeholder={t("keywordsPlaceholder")}
            value={text}
            onChange={(e) => {
              key.current = null;
              setText(e.target.value);
            }}
          />
          <span className="oml-hint">{t("formLede", { max: MAX_KEYWORDS, domain, depth: DEPTH })}</span>
        </label>
        <details className="oml-fold oml-fold-line">
          <summary>
            {t(`countries.${country}`)} · {t(`devices.${device}`)}
          </summary>
          <div className="cx-report-form-two">
            <label className="oml-lb">
              {t("countryLabel")}
              <select className="oml-in" value={country} onChange={(e) => {
                  key.current = null;
                  setCountry(e.target.value as Pais);
                }}>
                {(Object.keys(PAISES) as Pais[]).map((p) => (
                  <option key={p} value={p}>
                    {t(`countries.${p}`)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="oml-lb">
              <legend>{t("deviceLabel")}</legend>
              <div className="oml-seg cx-report-options">
                {DEVICES.map((d) => (
                  <label key={d} className="cx-report-option">
                    <input type="radio" name="dispositivo" value={d} checked={device === d} onChange={() => {
                        key.current = null;
                        setDevice(d);
                      }} />
                    <span>{t(`devices.${d}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </details>
        <div className="cx-tool-run">
          <button type="button" className="oml-btn" onClick={run} disabled={!can} aria-busy={pending}>
            {pending ? t("running") : t("run")}
          </button>
          <WhenBilling>
            <p className="oml-s">
              {t("cost", { keywords: keywords.length, cost: cost })} · {t("balance", { balance })}
            </p>
          </WhenBilling>
        </div>
        {pending ? <p className="oml-s">{t("runningNote")}</p> : null}
        {notice ? (
          <p className={notice.tom === "ok" ? "oml-p oml-ok" : "oml-p oml-bad cx-report-error"} role="status">
            {notice.texto}{" "}
            {notice.saldo ? <Link href={PURCHASE_PATH}>{t("topUp")}</Link> : null}
          </p>
        ) : null}
      </div>
    </section>
  );
}
