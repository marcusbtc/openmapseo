import Link from "@/ui/app/link";
import { getTranslations } from "next-intl/server";

import styles from "./inbox/inbox.module.css";

export async function ReviewTabs({ current, queued }: { current: "profile" | "all" | "queue" | "themes"; queued: number }) {
  const t = await getTranslations("app.reviewsInbox.tabs");
  return (
    <nav className={`oml-seg ${styles.tabs}`} aria-label={t("label")}>
      <Link href="/app/reviews" aria-current={current === "profile" ? "page" : undefined}>
        {t("profile")}
      </Link>
      <Link href="/app/reviews/all" aria-current={current === "all" ? "page" : undefined}>
        {t("all")}
      </Link>
      <Link href="/app/reviews/queue" aria-current={current === "queue" ? "page" : undefined}>
        {t("queue", { count: queued })}
      </Link>
      <Link href="/app/reviews/themes" aria-current={current === "themes" ? "page" : undefined}>
        {t("themes")}
      </Link>
    </nav>
  );
}
