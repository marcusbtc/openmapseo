import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/ui/app/page-header";
import { EngineScreen } from "@/features/engines/engine-screen";
import { GoogleEdit } from "@/features/posts/google-edit";
import { screenTitle } from "@/demo/health";
import { readTarget, cameFromLink } from "@/features/extension/target";

import "@/ui/app/reviews-posts.css";
import { clientGuard } from "@/features/team/guard";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("postsAnalysis")) } };
}

export default async function PostAnalysis({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, t] = await Promise.all([searchParams, getTranslations("app.alvo")]);
  return (
    <div className="oml-page ap">
      <PageHeader title={t("postsTitle")} lede={t("postsLede")} />
      <EngineScreen motor="postagens" alvo={readTarget(sp)} doLink={cameFromLink(sp)} />
      <GoogleEdit />
    </div>
  );
}
