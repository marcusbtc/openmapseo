import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { EmailSignIn } from "@/features/access/email-form";
import { emailSignInAvailable } from "@/features/access/email-link";
import { EMAIL_ERROR_SOURCE, emailLinkError } from "@/features/access/email-sign-in";
import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { signupOpen } from "@/features/access/signup";
import { localizedPath } from "@/features/site/locale-route";
import { pageOpenGraph } from "@/features/site/public";
import { isInstalled } from "@/platform/config";
import { parseLocale } from "@/platform/i18n/locale";
import { sessionUser } from "@/platform/auth/session";

import "@/ui/styles/oml.css";
import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("acesso");
  const page = { title: t("loginTitle"), description: t("loginSub") };
  return { ...page, openGraph: pageOpenGraph("/login", await getLocale(), page) };
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string | string[]; via?: string | string[] }> }) {
  const t = await getTranslations("acesso");
  if (!(await isInstalled())) redirect("/setup");
  if (await sessionUser()) redirect("/app");
  const locale = parseLocale(await getLocale());
  const query = await searchParams;
  const fromEmail = query.via === EMAIL_ERROR_SOURCE;
  const linkProblem = fromEmail ? emailLinkError(query.error) : null;
  const withEmail = await emailSignInAvailable();
  return (
    <AccessScreen
      titulo={t("loginTitle")}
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
      legal={
        <p className="ac-legal">
          {t.rich("loginTerms", {
            terms: (text) => <Link href={localizedPath("/terms", locale)}>{text}</Link>,
            privacy: (text) => <Link href={localizedPath("/privacy", locale)}>{text}</Link>,
          })}
        </p>
      }
    >
      {linkProblem ? (
        <div role="alert" className="ac-notice ac-notice--error">
          <p className="ac-notice-text">{t(`emailLinkError.${linkProblem}`)}</p>
        </div>
      ) : null}
      {withEmail ? (
        <>
          <EmailSignIn
            locale={locale}
            errorPage={`${localizedPath("/login", locale)}?via=${EMAIL_ERROR_SOURCE}`}
            text={{
              label: t("emailLabel"),
              placeholder: t("emailPlaceholder"),
              submit: t("emailContinue"),
              sending: t("emailSending"),
              sent: t.raw("emailSent") as string,
              invalid: t("emailInvalid"),
              busy: t("emailBusy"),
              failed: t("emailFailed"),
              again: t("emailAgain"),
            }}
          />
          <p className="ac-or">
            <span>{t("or")}</span>
          </p>
        </>
      ) : null}
      <GoogleSignIn intent={{ kind: "login" }} error={fromEmail ? undefined : query.error} />
    </AccessScreen>
  );
}
