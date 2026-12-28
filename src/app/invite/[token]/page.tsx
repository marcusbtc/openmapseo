import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { EmailSection } from "@/features/access/email-section";
import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { openInvite } from "@/features/team/team";
import { emailSignInAvailable } from "@/platform/auth/email-code";
import { parseLocale } from "@/platform/i18n/locale";

import "@/ui/styles/oml.css";
import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acesso");
  return { title: t("inviteTitleShort"), robots: { index: false, follow: false } };
}

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const { token } = await params;
  const [invite, t, te, locale, byEmail] = await Promise.all([openInvite(token), getTranslations("acesso"), getTranslations("app.equipe"), getLocale(), emailSignInAvailable()]);
  if (!invite) {
    return (
      <AccessScreen
        eyebrow={t("inviteStep")}
        title={t("inviteGoneTitle")}
        sub={t("inviteGoneSub")}
        footer={
          <Link href="/login" className="ac-back">
            {t("inviteGoLogin")}
          </Link>
        }
      >
        {null}
      </AccessScreen>
    );
  }
  return (
    <AccessScreen
      eyebrow={t("inviteStep")}
      title={t("inviteTitle", { agency: invite.accountName })}
      sub={t(byEmail ? "inviteSubEmail" : "inviteSub", { email: invite.email, role: te(`role.${invite.role}`) })}
      footer={
        <Link href="/login" className="ac-back">
          {t("inviteHaveAccount")}
        </Link>
      }
    >
      <EmailSection locale={parseLocale(locale)} invite={{ email: invite.email, token }} />
      <GoogleSignIn intent={{ kind: "invite", token }} error={(await searchParams).error} />
    </AccessScreen>
  );
}
