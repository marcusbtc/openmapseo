import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { GoogleSignIn } from "@/features/access/google-button";
import { AccessScreen } from "@/features/access/screen";
import { isInstalled } from "@/platform/config";
import { isSqlite } from "@/platform/db/db";

import "@/features/access/access.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("acesso");
  return { title: t("setupTitle") };
}

export default async function Install({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const t = await getTranslations("acesso");
  if (await isInstalled()) redirect("/login");
  return (
    <AccessScreen sobrelinha={t("setupStep")} titulo={t("setupTitle")} sub={t("setupSub")} rodape={<p className="ac-footer ac-footer--left">{t("setupNext")}</p>}>
      <GoogleSignIn intent={{ kind: "setup" }} error={(await searchParams).error} />
      <p className="ac-note">{isSqlite() ? t("dbLocal") : t("dbPg")}</p>
    </AccessScreen>
  );
}
