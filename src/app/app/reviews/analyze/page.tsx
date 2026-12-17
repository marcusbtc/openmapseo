import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { PageHeader } from "@/ui/app/page-header";
import { EngineScreen } from "@/features/engines/engine-screen";
import { screenTitle } from "@/demo/health";
import { readTarget, cameFromLink } from "@/features/extension/target";

import "@/ui/app/reviews-posts.css";
import { clientGuard } from "@/features/team/guard";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviewAnalysis")) } };
}

function kindHref(sp: Search, hotel: boolean): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (key === "hotel" || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) q.append(key, v);
  }
  if (hotel) q.set("hotel", "1");
  const text = q.toString();
  return text ? `/app/reviews/analyze?${text}` : "/app/reviews/analyze";
}

export default async function ReviewAnalysis({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, t] = await Promise.all([searchParams, getTranslations("app.alvo")]);
  const target = readTarget(sp);
  const hotel = target?.hotel === true || sp.hotel === "1";
  return (
    <div className="oml-page ap">
      <PageHeader
        title={hotel ? t("hotelTitle") : t("reviewsTitle")}
        lede={hotel ? t("hotelLede") : t("reviewsLede")}
      >
        <nav className="oml-seg ap-tabs" aria-label={t("analysisKind")}>
          <Link href={kindHref(sp, false)} aria-current={hotel ? undefined : "true"}>
            {t("reviewsTab")}
          </Link>
          <Link href={kindHref(sp, true)} aria-current={hotel ? "true" : undefined}>
            {t("hotelTab")}
          </Link>
        </nav>
      </PageHeader>
      <EngineScreen motor={hotel ? "hotel" : "avaliacoes"} alvo={target} doLink={cameFromLink(sp)} />
    </div>
  );
}
