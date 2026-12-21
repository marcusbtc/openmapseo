import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { EMAIL_ERROR_SOURCE, readLinkToken } from "@/features/access/email-sign-in";
import { SIGNED_IN_PATH } from "@/features/access/intent";
import { AccessScreen } from "@/features/access/screen";
import { localizedPath } from "@/features/site/locale-route";
import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";
import { parseLocale } from "@/platform/i18n/locale";

import "@/ui/styles/oml.css";
import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acesso");
  return { title: t("linkTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function EmailLinkPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const t = await getTranslations("acesso");
  const locale = parseLocale(await getLocale());
  const token = readLinkToken((await searchParams).token);
  const login = localizedPath("/login", locale);
  if (!token) {
    return (
      <AccessScreen
        titulo={t("linkMissingTitle")}
        sub={t("emailLinkError.expired")}
        rodape={
          <Link href={login} className="ac-back">
            {t("linkBack")}
          </Link>
        }
      >
        {null}
      </AccessScreen>
    );
  }
  return (
    <AccessScreen titulo={t("linkTitle")} sub={t("linkSub")}>
      <form action={`${AUTH_BASE_PATH}/magic-link/verify`} method="get" className="oml-page ac-email">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="callbackURL" value={SIGNED_IN_PATH} />
        <input type="hidden" name="errorCallbackURL" value={`${login}?via=${EMAIL_ERROR_SOURCE}`} />
        <button type="submit" className="oml-btn ac-email-submit">
          {t("linkSubmit")}
        </button>
      </form>
    </AccessScreen>
  );
}
