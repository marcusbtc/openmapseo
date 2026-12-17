import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";

import { inboxAccess } from "@/features/reviews/inbox-access";
import { InboxScreen } from "@/features/reviews/inbox-screen";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";
import "@/ui/app/reviews-posts.css";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviewsAll")) } };
}

export default async function AllProfilesReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, access] = await Promise.all([searchParams, inboxAccess()]);
  if (!access) {
    const t = await getTranslations("app.reviews");
    return (
      <div className="oml-page ap">
        <PageHeader title={t("title")} lede={t("noAccount")} />
      </div>
    );
  }
  return (
    <div className="oml-page ap">
      <InboxScreen sp={sp} access={access} />
    </div>
  );
}
