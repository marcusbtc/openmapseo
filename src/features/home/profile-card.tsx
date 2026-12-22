import { ArrowRight, Grid3X3 } from "lucide-react";
import Link from "next/link";

import type { Translate } from "@/features/health/types";
import { MiniGrade, Stars } from "@/features/home/charts";
import { initials, type HomeProfile } from "@/features/home/model";
import { OpenProfile, type ProfileOpener } from "@/features/home/open-profile";

const STATE_COLOR = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" } as const;

export function ProfileCard({
  p,
  t,
  top3Label,
  num,
  howLongAgo,
  atual,
  opener,
}: {
  p: HomeProfile;
  t: Translate;
  top3Label: string;
  num: Intl.NumberFormat;
  howLongAgo: (d: Date) => string;
  atual: boolean;
  opener: ProfileOpener;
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
      {p.grade ? (
        <div className="oml-row oml-sp in-profile-rank">
          <div className="oml-col in-tight in-profile-rank-text">
            <span className="oml-s">{t("avgRank")}</span>
            <span className="oml-row in-profile-rank-line">
              <span className="in-profile-num">{num.format(p.grade.avgRank)}</span>
              <span className="in-top3-pill" title={top3Label} aria-label={`${top3Label}: ${p.grade.top3Percent}%`}>
                {p.grade.top3Percent}%
              </span>
            </span>
            <span className="oml-s in-profile-keyword" title={p.grade.keyword}>
              {p.grade.keyword}
            </span>
          </div>
          <OpenProfile
            opener={opener}
            profileId={p.id}
            href="/app/grid"
            label={t("openGrid", { name: p.nome })}
            className="in-mini"
            fallback={<MiniGrade size={p.grade.size} cells={p.grade.cells} />}
          >
            <MiniGrade size={p.grade.size} cells={p.grade.cells} />
          </OpenProfile>
        </div>
      ) : (
        <div className="in-profile-noscan">
          <span className="oml-s in-profile-noscan-text">
            <Grid3X3 size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{t("noScan")}</span>
          </span>
          <OpenProfile opener={opener} profileId={p.id} href="/app/grid" label={`${t("seeGrid")}: ${p.nome}`} className="in-profile-noscan-link">
            {t("seeGrid")}
            <ArrowRight size={13} strokeWidth={2} aria-hidden="true" />
          </OpenProfile>
        </div>
      )}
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
        <OpenProfile opener={opener} profileId={p.id} className="oml-btn2 oml-sm" href="/app/health">
          {!p.saude ? t("readNow") : openItems ? t("toReview", { n: openItems }) : t("nothingWaiting")}
        </OpenProfile>
      </div>
    </article>
  );
}
