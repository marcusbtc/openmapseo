import Link from "next/link";

import type { Translate } from "@/features/health/types";
import { MiniGrade, Stars } from "@/features/home/charts";
import { initials, type HomeProfile } from "@/features/home/model";

const STATE_COLOR = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" } as const;

export function ProfileCard({
  p,
  t,
  num,
  howLongAgo,
  atual,
}: {
  p: HomeProfile;
  t: Translate;
  num: Intl.NumberFormat;
  howLongAgo: (d: Date) => string;
  atual: boolean;
}) {
  const openItems = p.saude ? p.saude.items.filter((i) => i.pointsLost > 0).length : 0;
  return (
    <article className="oml-card in-profile" data-current={atual ? "" : undefined}>
      <div className="oml-row oml-sp in-profile-head">
        <div className="oml-row in-profile-name">
          <span className="oml-av in-av">{initials(p.nome)}</span>
          <div className="oml-col in-tight">
            <Link href={`/app?perfil=${encodeURIComponent(p.id)}`} className="in-profile-link" aria-current={atual ? "page" : undefined}>
              {p.nome}
            </Link>
            <span className="oml-s">{[p.cidade, p.categoria].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
        <span className="in-badge" data-color={STATE_COLOR[p.estado]}>
          <i />
          {t(`status.${p.estado}`)}
        </span>
      </div>
      <div className="oml-row oml-sp in-profile-rank">
        <div className="oml-col in-tight">
          <span className="oml-s">{t("avgRank")}</span>
          <span className="in-profile-num" data-empty="">
            –
          </span>
          <span className="oml-s">{t("noScan")}</span>
        </div>
        <Link href="/app/grid" aria-label={t("openGrid", { name: p.nome })} className="in-mini">
          <MiniGrade />
        </Link>
      </div>
      <hr className="in-line" />
      <div className="oml-col in-profile-data">
        {p.nota !== null ? (
          <span className="oml-row in-stars">
            <Stars nota={p.nota} aria={t("stars", { rating: num.format(p.nota) })} />
            <span className="oml-mono in-strong">{num.format(p.nota)}</span>
            {p.avaliacoes !== null ? <span className="oml-s">· {p.avaliacoes}</span> : null}
          </span>
        ) : (
          <span className="oml-s">{t("noRating")}</span>
        )}
        <div className="oml-col in-tight">
          <div className="oml-row oml-sp">
            <span className="in-t2">{t("fieldsReady")}</span>
            <span className="oml-mono in-strong">{p.saude ? `${p.saude.prontos}/${p.saude.total}` : "–"}</span>
          </div>
          <span className="oml-bar">
            <i style={{ width: p.saude && p.saude.total ? `${Math.round((p.saude.prontos / p.saude.total) * 100)}%` : "0%" }} />
          </span>
        </div>
      </div>
      <div className="oml-row oml-sp in-profile-foot">
        <span className="oml-s">{p.saude ? t("readAgo", { when: howLongAgo(p.saude.lidaEm) }) : t("notRead")}</span>
        {!p.saude ? (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("readNow")}
          </Link>
        ) : openItems ? (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("toReview", { n: openItems })}
          </Link>
        ) : (
          <Link className="oml-btn2 oml-sm" href="/app/health">
            {t("nothingWaiting")}
          </Link>
        )}
      </div>
    </article>
  );
}
