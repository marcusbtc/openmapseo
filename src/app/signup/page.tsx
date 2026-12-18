import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { chosenPlanText } from "@/features/access/chosen-plan";
import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { signupOpen } from "@/features/access/signup";
import { entryPrice } from "@/features/billing/fee-text";
import { isBillingOn } from "@/features/billing/mode";
import { CHOSEN_PACK_COOKIE } from "@/features/paywall/chosen-pack";
import { localizedPath } from "@/features/site/locale-route";
import { pageOpenGraph } from "@/features/site/public";
import { isInstalled } from "@/platform/config";
import { parseLocale } from "@/platform/i18n/locale";
import { sessionUser } from "@/platform/auth/session";

import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("acesso");
  const page = { title: t("signupTitle"), description: t("signupSub") };
  return { ...page, openGraph: pageOpenGraph("/signup", await getLocale(), page) };
}

export default async function Signup({ searchParams }: { searchParams: Promise<{ error?: string | string[]; pack?: string | string[] }> }) {
  const t = await getTranslations("acesso");
  if (!(await isInstalled())) redirect("/setup");
  const locale = parseLocale(await getLocale());
  if (!signupOpen()) redirect(localizedPath("/login", locale));
  if (await sessionUser()) redirect("/app");
  const query = await searchParams;
  const sub = isBillingOn() ? `${t("signupSub")} ${t("signupPaywall", { price: await entryPrice() })}` : t("signupSub");
  const pack = typeof query.pack === "string" ? query.pack : (await cookies()).get(CHOSEN_PACK_COOKIE)?.value;
  const plan = isBillingOn() ? chosenPlanText(pack, locale, (key, values) => t(key, values)) : null;
  return (
    <AccessScreen
      titulo={t("signupTitle")}
      sub={sub}
      rodape={
        <p className="ac-footer">
          {t("signupHaveAccount")}{" "}
          <Link href={localizedPath("/login", locale)} className="ac-back">
            {t("signupSignIn")}
          </Link>
        </p>
      }
    >
      {plan ? (
        <p className="ac-notice" data-signup="plan">
          {plan}
        </p>
      ) : null}
      <div data-signup="google">
        <GoogleSignIn intent={{ kind: "signup" }} error={query.error} />
        <p className="ac-consent">
          <span>
            {t.rich("signupGoogleTerms", {
              terms: (text) => (
                <Link href={localizedPath("/terms", locale)} target="_blank">
                  {text}
                </Link>
              ),
              privacy: (text) => (
                <Link href={localizedPath("/privacy", locale)} target="_blank">
                  {text}
                </Link>
              ),
            })}
          </span>
        </p>
      </div>
    </AccessScreen>
  );
}
