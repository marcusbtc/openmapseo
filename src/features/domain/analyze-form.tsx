"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { withBusiness } from "@/ui/app/business-address";
import { analyzeDomainAction } from "@/features/domain/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { fill } from "@/platform/i18n/fill";
import { useWork } from "@/ui/state/use-work";
import { ViewOnlyNote, useCanWrite } from "@/ui/app/writer";

export type AnalyzeTexts = {
  domainLabel: string;
  countryLabel: string;
  countries: Array<{ value: string; label: string }>;
  button: string;
  analyzing: string;
  cost: string;
  balance: string;
  topUp: string;
  done: string;
  doneWithoutBacklinks: string;
  repeated: string;
  balanceError: string;
  noAccessError: string;
  noSubscriptionError: string;
  domainError: string;
  apiError: string;
  invalidError: string;
};

export function AnalyzeDomain({ profileId, t, configured, initialDomain, initialCountry }: { profileId: string | null; t: AnalyzeTexts; configured: boolean; initialDomain: string; initialCountry: string }) {
  const canWrite = useCanWrite();
  const router = useRouter();
  const [pending, begin] = useWork();
  const [domain, setDomain] = useState(initialDomain);
  const [country, setCountry] = useState(initialCountry);
  const [comingFrom, setComingFrom] = useState({ initialDomain, initialCountry });
  if (comingFrom.initialDomain !== initialDomain || comingFrom.initialCountry !== initialCountry) {
    setComingFrom({ initialDomain, initialCountry });
    setDomain(initialDomain);
    setCountry(initialCountry);
  }
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string; balance?: boolean } | null>(null);
  const key = useRef<string | null>(null);

  function analyze(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) return;
    key.current ??= `d${crypto.randomUUID().replace(/-/g, "")}`;
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof analyzeDomainAction>>;
      try {
        r = await analyzeDomainAction(profileId, domain, country, used);
      } catch {
        setNotice({ tone: "erro", text: t.apiError });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tone: "ok", text: r.repeated ? t.repeated : r.backlinks ? t.done : t.doneWithoutBacklinks });
        setDomain(r.domain);
        router.push(withBusiness(`/app/domain?d=${encodeURIComponent(r.domain)}`, profileId));
        router.refresh();
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tone: "erro", text: fill(t.balanceError, { balance: r.balance, cost: r.cost }), balance: true });
          break;
        case "sem_acesso":
          setNotice({ tone: "erro", text: t.noAccessError });
          break;
        case "sem_assinatura":
          setNotice({ tone: "erro", text: t.noSubscriptionError });
          break;
        case "dominio":
          setNotice({ tone: "erro", text: t.domainError });
          break;
        case "invalido":
          setNotice({ tone: "erro", text: t.invalidError });
          break;
        default:
          setNotice({ tone: "erro", text: t.apiError });
      }
    });
  }

  if (!canWrite) return <ViewOnlyNote />;
  return (
    <form className="dom-form" onSubmit={analyze}>
      <div className="dom-fields">
        <label className="oml-lb">
          {t.domainLabel}
          <input
            className="oml-in"
            name="dominio"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="example.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            required
            maxLength={300}
          />
        </label>
        <label className="oml-lb">
          {t.countryLabel}
          <select className="oml-in" name="pais" value={country} onChange={(e) => setCountry(e.target.value)}>
            {t.countries.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="dom-submit">
        <button type="submit" className="oml-btn" disabled={pending || !configured} aria-busy={pending}>
          {pending ? t.analyzing : t.button}
        </button>
        <WhenBilling uses="data">
          <p className="oml-s">
            {t.cost} · {t.balance}
          </p>
        </WhenBilling>
      </div>
      {notice ? (
        <p className="oml-notice" data-tone={notice.tone === "ok" ? "ok" : "bad"} role="status">
          {notice.text}{" "}
          {notice.balance ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </form>
  );
}
