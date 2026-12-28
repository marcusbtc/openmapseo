"use client";

import { useTranslations } from "next-intl";

import { ClientTexts } from "@/platform/i18n/client-texts/client-texts";
import { cookieLocale, htmlLanguage } from "@/platform/i18n/locale";
import { answerTexts } from "@/ui/state/answer-texts";
import { Answers } from "@/ui/state/answers";
import { Crash } from "@/ui/state/crash";

import "@/ui/styles/tokens.css";
import "@/ui/styles/globals.css";
import "@/ui/styles/answers.css";
import "@/ui/styles/oml.css";

function CrashPage(props: { error: unknown; retry: () => void }) {
  const t = useTranslations("acesso.answers");
  return (
    <Answers texts={answerTexts(t)}>
      <Crash {...props} home="/" />
    </Answers>
  );
}

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  const locale = cookieLocale(typeof document === "undefined" ? "" : document.cookie);
  return (
    <html lang={htmlLanguage(locale)}>
      <body>
        <ClientTexts locale={locale}>
          <CrashPage {...props} />
        </ClientTexts>
      </body>
    </html>
  );
}
