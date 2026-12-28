"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import { withBusiness } from "@/ui/app/business-address";
import Link from "@/ui/app/link";
import { ViewOnlyNote, useCanWrite } from "@/ui/app/writer";
import { say } from "@/ui/state/signals";
import { useWork } from "@/ui/state/use-work";

import { askQuestionsAction } from "./actions";
import { questionsAddress } from "./address";
import { SUBJECT_MAX, SUBJECT_MIN } from "./limits";
import type { AskResult } from "./store";

type Notice = { text: string; topUp?: boolean };
type Failure = Extract<AskResult, { ok: false }>;

const FAILURE_KEY = { assunto: "errorSubject", invalido: "errorInvalid", sem_acesso: "errorNoAccess", em_andamento: "errorRunning", vazio: "errorEmpty", api: "errorApi" } as const;

type Props = {
  profileId: string | null;
  countries: ReadonlyArray<{ id: string; name: string }>;
  subject: string;
  country: string;
  answered: boolean;
  configured: boolean;
  credits: number;
  balance: number;
};

export function AskForm({ profileId, countries, answered, configured, credits, balance, ...initial }: Props) {
  const t = useTranslations("app.questions");
  const canWrite = useCanWrite();
  const router = useRouter();
  const [pending, begin] = useWork();
  const [subject, setSubject] = useState(initial.subject);
  const [country, setCountry] = useState(initial.country);
  const [shown, setShown] = useState(initial);
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);
  if (shown.subject !== initial.subject || shown.country !== initial.country) {
    setShown(initial);
    setSubject(initial.subject);
    setCountry(initial.country);
    setNotice(null);
  }

  const failed = (result: Failure): Notice =>
    result.codigo === "saldo" ? { text: t("errorBalance", { balance: result.balance, cost: result.cost }), topUp: true } : { text: t(FAILURE_KEY[result.codigo]) };

  function ask(event: FormEvent) {
    event.preventDefault();
    key.current ??= `q${crypto.randomUUID().replaceAll("-", "")}`;
    const used = key.current;
    setNotice(null);
    begin(
      async () => {
        const result = await askQuestionsAction(profileId, subject, country, used);
        key.current = null;
        if (!result.ok) return setNotice(failed(result));
        say(result.repeated ? t("repeated") : t("done", { n: result.questions }));
        router.push(withBusiness(questionsAddress(result.subject, result.country), profileId));
      },
      () => setNotice({ text: t("errorApi") }),
    );
  }

  if (!canWrite) return <ViewOnlyNote />;
  const again = answered && subject.trim() === initial.subject && country === initial.country;
  return (
    <form className="qs-form" onSubmit={ask}>
      <div className="qs-fields">
        <label className="oml-lb">
          {t("subjectLabel")}
          <input className="oml-in" name="subject" type="text" autoComplete="off" placeholder={t("subjectPlaceholder")} value={subject} onChange={(event) => setSubject(event.target.value)} required minLength={SUBJECT_MIN} maxLength={SUBJECT_MAX} />
        </label>
        <label className="oml-lb">
          {t("countryLabel")}
          <select className="oml-in" name="country" value={country} onChange={(event) => setCountry(event.target.value)}>
            {countries.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={again ? "oml-btn2" : "oml-btn"} disabled={pending || !configured} aria-busy={pending}>
          {t(pending ? "asking" : again ? "askAgain" : "ask")}
        </button>
      </div>
      <WhenBilling uses="data">
        <p className="oml-s">
          {t("cost", { credits })} · {t("balance", { balance })}
        </p>
      </WhenBilling>
      {notice ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {notice.text} {notice.topUp ? <Link href={PURCHASE_PATH}>{t("topUp")}</Link> : null}
        </p>
      ) : null}
    </form>
  );
}
