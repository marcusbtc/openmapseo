import { getTranslations } from "next-intl/server";

import type { Locale } from "@/platform/i18n/locale";

import { emailSignInAvailable } from "@/platform/auth/email-code";
import { EmailSignIn } from "./email-form";
import { signupOpen } from "@/platform/auth/signup";

export async function EmailSection({ locale, invite }: { locale: Locale; invite?: { email: string; token: string } }) {
  if (!(await emailSignInAvailable())) return null;
  const t = await getTranslations("acesso");
  return (
    <>
      <EmailSignIn
        locale={locale}
        invited={invite ? { ...invite, submit: t("inviteSendCode") } : undefined}
        text={{
          address: {
            label: t("emailLabel"),
            placeholder: t("emailPlaceholder"),
            submit: t("emailContinue"),
            sending: t("emailSending"),
            problems: { invalid: t("emailInvalid"), busy: t("emailBusy"), failed: t("emailFailed") },
          },
          code: {
            label: t("codeLabel"),
            submit: t("codeSubmit"),
            checking: t("codeChecking"),
            resend: t("codeResend"),
            sending: t("emailSending"),
            again: t("emailAgain"),
            problems: {
              incomplete: t("codeIncomplete"),
              wrong: t("codeWrong"),
              expired: t("codeExpired"),
              exhausted: t("codeExhausted"),
              busy: t("emailBusy"),
              failed: t("codeFailed"),
              notSent: t("emailFailed"),
            },
          },
          sent: t.raw(invite || signupOpen() ? "emailSentOpen" : "emailSent") as string,
          newest: t("emailNewest"),
        }}
      />
      <p className="ac-or">
        <span>{t("or")}</span>
      </p>
    </>
  );
}
