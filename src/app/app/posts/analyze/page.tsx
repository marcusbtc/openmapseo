import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { PostAnalysisScreen } from "@/features/post-analysis/screen";
import { screenTitle } from "@/demo/health";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/app/reviews-posts.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("postsAnalysis")) } };
}

export default async function PostAnalysis({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/posts/analyze", query);
  if (screen.notice) return screen.notice;
  const t = await getTranslations("app.alvo");
  return (
    <div className="oml-page ap">
      <PageHeader title={t("postsTitle")} lede={t("postsLede")}>
        <BusinessSelect />
      </PageHeader>
      {screen.business ? (
        <PostAnalysisScreen key={screen.business.id} query={query} business={screen.business} />
      ) : (
        <section className="oml-empty">
          <p className="oml-p">{t("postsNoProfile")}</p>
          <Link className="oml-btn" href="/app/profile">
            {t("postsConnect")}
          </Link>
        </section>
      )}
    </div>
  );
}
