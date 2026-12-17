import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { openInvite } from "@/features/team/team";

import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acesso");
  return { title: t("inviteTitleShort"), robots: { index: false, follow: false } };
}

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const { token } = await params;
  const [invite, t, te] = await Promise.all([openInvite(token), getTranslations("acesso"), getTranslations("app.equipe")]);
  if (!invite) {
    return (
      <AccessScreen
        sobrelinha={t("inviteStep")}
        titulo={t("inviteGoneTitle")}
        sub={t("inviteGoneSub")}
        rodape={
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
      sobrelinha={t("inviteStep")}
      titulo={t("inviteTitle", { agency: invite.accountName })}
      sub={t("inviteSub", { email: invite.email, role: te(`role.${invite.papel}`) })}
      rodape={
        <Link href="/login" className="ac-back">
          {t("inviteHaveAccount")}
        </Link>
      }
    >
      <GoogleSignIn intent={{ kind: "invite", token }} error={(await searchParams).error} />
    </AccessScreen>
  );
}
