import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { signupOpen } from "@/features/access/signup";
import { localizedPath } from "@/features/site/locale-route";
import { pageOpenGraph } from "@/features/site/public";
import { isInstalled } from "@/platform/config";
import { parseLocale } from "@/platform/i18n/locale";
import { sessionUser } from "@/platform/auth/session";

import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("acesso");
  const page = { title: t("loginTitle"), description: t("loginSub") };
  return { ...page, openGraph: pageOpenGraph("/login", await getLocale(), page) };
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const t = await getTranslations("acesso");
  if (!(await isInstalled())) redirect("/setup");
  if (await sessionUser()) redirect("/app");
  const locale = parseLocale(await getLocale());
  return (
    <AccessScreen
      titulo={t("loginTitle")}
      sub={t("loginSub")}
      rodape={
        signupOpen() ? (
          <p className="ac-footer">
            {t("loginNoAccount")}{" "}
            <Link href={localizedPath("/signup", locale)} className="ac-back">
              {t("loginSignup")}
            </Link>
          </p>
        ) : (
          <p className="ac-footer">
            {t("loginSoon")}{" "}
            <Link href={localizedPath("/demo", locale)} className="ac-back">
              {t("loginDemo")}
            </Link>
          </p>
        )
      }
    >
      <GoogleSignIn intent={{ kind: "login" }} error={(await searchParams).error} />
    </AccessScreen>
  );
}
