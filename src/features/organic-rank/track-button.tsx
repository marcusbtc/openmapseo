"use client";

import { WhenBilling } from "@/features/credits/when-billing";
import { discounted, type Discount } from "@/platform/selling/discount";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { trackRankAction, type TrackActionResult } from "@/features/organic-rank/actions";
import { DEVICES, clearKeywords, MAX_KEYWORDS, MAX_KEYWORD_LENGTH, COUNTRIES, DEPTH, type Device, type Country } from "@/features/organic-rank/read";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

function newKey(): string {
  return `p${crypto.randomUUID().replace(/-/g, "")}`;
}

type T = ReturnType<typeof useTranslations<"app.rankings">>;
type Notice = { tone: "ok" | "erro"; text: string; balance?: boolean };

function trackNotice(r: TrackActionResult, t: T): Notice {
  if (r.ok) {
    if (r.repetida) return { tone: "ok", text: t("doneRepeated") };
    const base = t("done", { done: r.feitas, found: r.achadas, credits: r.charged, max: DEPTH });
    return { tone: "ok", text: r.falharam > 0 ? `${base} ${t("donePartial", { failed: r.falharam })}` : base };
  }
  switch (r.codigo) {
    case "saldo":
      return { tone: "erro", text: t("errorBalance", { balance: r.balance, cost: r.cost }), balance: true };
    case "confirmar":
      return { tone: "erro", text: t("errorPrice", { cost: r.cost }) };
    case "sem_acesso":
      return { tone: "erro", text: t("errorNoAccess") };
    case "sem_palavras":
      return { tone: "erro", text: t("errorNoKeywords") };
    case "sem_perfil":
      return { tone: "erro", text: t("errorNoProfile") };
    case "sem_site":
      return { tone: "erro", text: t("errorNoSite") };
    case "invalido":
      return { tone: "erro", text: t("errorInvalid") };
    default:
      return { tone: "erro", text: t("errorApi") };
  }
}

export function TrackRank({
  profileId,
  initialKeywords,
  initialCountry,
  initialDevice,
  unitPrice,
  discount = null,
  balance: balance,
  configured,
  domain: domain,
}: {
  profileId: string;
  initialKeywords: string[];
  initialCountry: Country;
  initialDevice: Device;
  unitPrice: number;
  discount?: Discount | null;
  balance: number;
  configured: boolean;
  domain: string;
}) {
  const t = useTranslations("app.rankings");
  const [text, setText] = useState(initialKeywords.join("\n"));
  const [country, setCountry] = useState<Country>(initialCountry);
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
        r = await trackRankAction({ profileId, keywords: keywords, country: country, device: device, key: used, confirmedCost: cost });
      } catch {
        setNotice({ tone: "erro", text: t("errorApi") });
        return;
      }
      key.current = null;
      setNotice(trackNotice(r, t));
    });
  }

  return (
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
                setCountry(e.target.value as Country);
              }}>
              {(Object.keys(COUNTRIES) as Country[]).map((p) => (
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
        <WhenBilling uses="data">
          <p className="oml-s">
            {t("cost", { keywords: keywords.length, cost: cost })} · {t("balance", { balance })}
          </p>
        </WhenBilling>
      </div>
      {pending ? <p className="oml-s">{t("runningNote")}</p> : null}
      {notice ? (
        <p className={notice.tone === "ok" ? "oml-p oml-ok" : "oml-p oml-bad cx-report-error"} role="status">
          {notice.text}{" "}
          {notice.balance ? <Link href={PURCHASE_PATH}>{t("topUp")}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
