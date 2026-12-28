"use client";

import Link from "@/ui/app/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { useWork } from "@/ui/state/use-work";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

import { researchPromptsAction, savePromptsAction } from "./actions";
import { cleanPrompts, MAX_PROMPTS } from "./model";

type Notice = { ok: boolean; text: string; balance?: boolean };

function newKey(): string {
  return `r${crypto.randomUUID().replace(/-/g, "")}`;
}

export function PromptsPanel({ profileId, initial, researchOn, price, balance, language }: { profileId: string; initial: string[]; researchOn: boolean; price: number; balance: number; language: string }) {
  const t = useTranslations("app.aiPrompts");
  const ta = useTranslations("app.aiOverview");
  const [text, setText] = useState(initial.join("\n"));
  const [pending, start] = useWork();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);
  const prompts = cleanPrompts(text.split("\n"));

  function research() {
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    start(async () => {
      try {
        const r = await researchPromptsAction({ profileId, key: used, language });
        key.current = null;
        if (r.ok) {
          setText(r.prompts.join("\n"));
          setNotice({ ok: true, text: t("researched", { n: r.prompts.length, credits: r.charged }) });
        } else setNotice({ ok: false, text: t(`errors.${r.code}`), balance: r.code === "balance" });
      } catch {
        setNotice({ ok: false, text: ta("errorApi") });
      }
    });
  }

  function save() {
    start(async () => {
      try {
        const r = await savePromptsAction(profileId, prompts);
        setNotice(r.ok ? { ok: true, text: t("saved", { n: r.count }) } : { ok: false, text: t(`errors.${r.code}`) });
      } catch {
        setNotice({ ok: false, text: ta("errorApi") });
      }
    });
  }

  return (
    <section className="oml-card" aria-labelledby="ai-prompts-list" data-ai="prompts">
      <h2 id="ai-prompts-list" className="oml-h3">
        {t("listTitle")}
      </h2>
      <WriterOnly instead={<ViewOnlyNote />}>
        <div className="oml-form">
          {researchOn ? (
            <div className="cx-tool-run">
              <button type="button" className="oml-btn" onClick={research} disabled={pending} aria-busy={pending} data-ai="prompts-research">
                {pending ? t("researching") : t("research", { credits: price })}
              </button>
              <p className="oml-s">
                {t("researchNote")}
                <WhenBilling uses="text"> · {ta("balance", { balance })}</WhenBilling>
              </p>
            </div>
          ) : (
            <p className="oml-notice" data-tone="warn" role="note">
              {t("researchOff")}
            </p>
          )}
          <label className="oml-lb">
            {t("listLabel")}
            <textarea className="oml-in" rows={Math.min(16, Math.max(6, prompts.length + 1))} value={text} placeholder={t("listPlaceholder")} onChange={(e) => setText(e.target.value)} />
            <span className="oml-hint">{t("listHint", { n: prompts.length, max: MAX_PROMPTS })}</span>
          </label>
          <div className="oml-row">
            <button type="button" className="oml-btn2" onClick={save} disabled={pending} data-ai="prompts-save">
              {t("save")}
            </button>
          </div>
          {notice ? (
            <p className={notice.ok ? "oml-p oml-ok" : "oml-p oml-bad"} role="status">
              {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{ta("topUp")}</Link> : null}
            </p>
          ) : null}
        </div>
      </WriterOnly>
      {initial.length ? (
        <ul className="cx-report-list" data-ai="prompts-use">
          {initial.map((p) => (
            <li key={p} className="oml-li">
              <span>{p}</span>
              <WriterOnly>
                <Link className="oml-btn3 oml-sm" href={`/app/ai-overview/grid?${new URLSearchParams({ prompt: p }).toString()}`}>
                  {t("useInGrid")}
                </Link>
              </WriterOnly>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
