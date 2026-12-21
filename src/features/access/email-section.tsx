import { getTranslations } from "next-intl/server";

import { localizedPath } from "@/features/site/locale-route";
import type { Locale } from "@/platform/i18n/locale";

import { EmailSignIn } from "./email-form";
import { emailSignInAvailable } from "./email-link";
import { EMAIL_ERROR_SOURCE } from "./email-sign-in";
import { signupOpen } from "./signup";

export async function EmailSection({ locale }: { locale: Locale }) {
  if (!(await emailSignInAvailable())) return null;
  const t = await getTranslations("acesso");
  return (
    <>
      <EmailSignIn
        locale={locale}
        errorPage={`${localizedPath("/login", locale)}?via=${EMAIL_ERROR_SOURCE}`}
        text={{
          label: t("emailLabel"),
          placeholder: t("emailPlaceholder"),
          submit: t("emailContinue"),
          sending: t("emailSending"),
          sent: t.raw(signupOpen() ? "emailSentOpen" : "emailSent") as string,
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
  );
}
