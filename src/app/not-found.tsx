import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { NotFoundLinks } from "@/features/access/not-found-links";
import { AccessScreen } from "@/features/access/screen";

import "@/features/access/access.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acesso");
  return { title: t("missing") };
}

export default async function NotFound() {
  const t = await getTranslations("acesso");
  return (
    <AccessScreen titulo={t("missing")} sub={t("missingBody")}>
      <NotFoundLinks home={t("back")} app={t("missingApp")} />
    </AccessScreen>
  );
}
