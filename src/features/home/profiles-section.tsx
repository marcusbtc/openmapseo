import Link from "next/link";

import type { Translate } from "@/features/health/types";
import type { HomeProfile, Order } from "@/features/home/model";
import type { ProfileOpener } from "@/features/home/open-profile";
import { ProfileCard } from "@/features/home/profile-card";

export function ProfilesSection({
  t,
  profiles,
  viewedId,
  order,
  top3Label,
  num,
  howLongAgo,
  opener,
}: {
  t: Translate;
  profiles: HomeProfile[];
  viewedId: string | null;
  order: Order;
  top3Label: string;
  num: Intl.NumberFormat;
  howLongAgo: (d: Date) => string;
  opener: ProfileOpener;
}) {
  const orderLink = (o: Order) => {
    const q = new URLSearchParams();
    if (viewedId) q.set("perfil", viewedId);
    if (o !== "precisa") q.set("ordem", o);
    const qs = q.toString();
    return qs ? `/app?${qs}` : "/app";
  };

  return (
    <section aria-labelledby="in-perfis" className="oml-col in-profiles">
      <div className="oml-row oml-sp in-bottom">
        <div className="oml-col in-tight">
          <h2 id="in-perfis" className="oml-h2 in-h2-large">
            {t("profilesTitle")}
          </h2>
          <p className="oml-s">{t(`profilesSub.${order}`)}</p>
        </div>
        <div className="oml-row">
          {profiles.length > 1 ? (
            <nav className="oml-seg" aria-label={t("sortLabel")}>
              {(["precisa", "saude", "nome"] as const).map((o) => (
                <Link key={o} href={orderLink(o)} aria-current={order === o ? "page" : undefined}>
                  {t(`sort.${o}`)}
                </Link>
              ))}
            </nav>
          ) : null}
          <Link className="oml-btn2 oml-sm" href="/app/profile">
            {t("connect")}
          </Link>
        </div>
      </div>
      <div className="in-cards">
        {profiles.map((p) => (
          <ProfileCard key={p.id} p={p} t={t} top3Label={top3Label} num={num} howLongAgo={howLongAgo} atual={viewedId === p.id} opener={opener} />
        ))}
      </div>
    </section>
  );
}
