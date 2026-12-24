import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { inboxAccess } from "@/features/reviews/inbox/inbox-access";
import { QueueScreen } from "@/features/reviews/queue-screen";
import { PageHeader } from "@/ui/app/page-header";
import "@/ui/app/reviews-posts.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviewsQueue")) } };
}

export default async function ReviewQueuePage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/reviews/queue", sp);
  if (screen.notice) return screen.notice;
  const access = await inboxAccess();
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
      <QueueScreen sp={sp} access={access} business={screen.business} />
    </div>
  );
}
