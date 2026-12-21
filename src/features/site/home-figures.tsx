import { MousePointer2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { SAMPLE_GRID_DATA, sampleGridRanks } from "@/demo/grid";
import { Figure } from "@/features/site/figure";
import { SAMPLE_PROFILES } from "@/features/site/home-content";
import { Pins } from "@/features/site/pins";

type FigureProps = { t: Awaited<ReturnType<typeof getTranslations<"site.home">>> };

const FLOATING = {
  grid: "mini-float mini-float-grid",
  reviews: "mini-float mini-float-reviews",
  calendar: "mini-float mini-float-calendar",
  report: "mini-float mini-float-report",
  profiles: "mini-float mini-float-profiles",
} as const;

const CURSOR = {
  grid: "mini-cursor mini-cursor-grid",
  reviews: "mini-cursor mini-cursor-reviews",
  calendar: "mini-cursor mini-cursor-calendar",
  profiles: "mini-cursor mini-cursor-profiles",
} as const;

function Floating({ place, children }: { place: keyof typeof FLOATING; children: ReactNode }) {
  return <span className={FLOATING[place]}>{children}</span>;
}

function Cursor({ place }: { place: keyof typeof CURSOR }) {
  return (
    <span className={CURSOR[place]}>
      <MousePointer2 size={20} />
    </span>
  );
}

function GridFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figGridTitle")}
      legenda={t("figGridCaption")}
      window={t("panel.menuGrid")}
      active={1}
      about={
        <>
          <Floating place="grid">
            <span className="mini-float-gray">{t("figGridWhere")}</span>
            <span className="mini-float-number">#1</span>
            <span className="mini-float-up">{t("figGridUp")}</span>
          </Floating>
          <Cursor place="grid" />
        </>
      }
    >
      <span className="mini-tag">{t("figGridKeyword")}</span>
      <Pins voce={t("panel.you")} rotulo={t("figGridTitle")} grade={sampleGridRanks(SAMPLE_GRID_DATA)} />
    </Figure>
  );
}

function ReviewsFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figReviewsTitle")}
      legenda={t("figReviewsCaption")}
      window={t("panel.menuReviews")}
      active={2}
      about={
        <>
          <Floating place="reviews">
            <span className="mini-float-gray">★★☆☆☆ · {t("figReviewsWho")}</span>
            <span className="hang-quote">{t("figReviewsQuote")}</span>
            <span className="mini-float-draft">{t("figReviewsDraft")}</span>
            <span className="mini-float-button">{t("figReviewsApprove")}</span>
          </Floating>
          <Cursor place="reviews" />
        </>
      }
    >
      {[0, 1, 2, 3].map((row) => (
        <span key={row} className="mini-line">
          <i className="mini-ball" />
          <span className="mini-stack">
            <i className="mini-dash mini-dash-40" data-strong="true" />
            <i className="mini-dash mini-dash-80" />
          </span>
        </span>
      ))}
    </Figure>
  );
}

function CalendarFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figCalendarTitle")}
      legenda={t("figCalendarCaption")}
      window={t("panel.menuPosts")}
      active={3}
      about={
        <>
          <Floating place="calendar">
            <span>{t("figCalendarPost")}</span>
            <span className="mini-float-gray">{t("figCalendarProfiles")}</span>
          </Floating>
          <Cursor place="calendar" />
        </>
      }
    >
      <i className="mini-dash mini-dash-36" data-strong="true" />
      <span className="mini-calendar">
        {Array.from({ length: 21 }, (_, day) => (
          <span key={day} data-post={day === 1 || day === 5 || day === 15 ? "true" : "false"}>
            {day + 1}
          </span>
        ))}
      </span>
    </Figure>
  );
}

function CategoriesFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figCategoriesTitle")}
      legenda={t("figCategoriesCaption")}
      window={t("panel.menuCategories")}
      active={4}
    >
      {(["figCategoriesA", "figCategoriesB", "figCategoriesC"] as const).map((key, index) => (
        <span key={key} className="mini-line">
          <span className="mini-stack" data-line={index === 2 ? "true" : undefined}>
            <span className="mini-name">{t(key)}</span>
            {index === 2 ? <span className="mini-missing">{t("figCategoriesMissing")}</span> : null}
          </span>
          <span className="mini-meter">
            <i style={{ width: `${88 - index * 22}%` }} />
          </span>
        </span>
      ))}
      <span className="mini-line">
        <i className="mini-dash mini-dash-50" />
      </span>
    </Figure>
  );
}

function PreAnalysisFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figPreTitle")}
      legenda={t("figPreCaption")}
      window={t("panel.menuDashboard")}
      active={0}
      about={
        <Floating place="report">
          <span className="mini-pdf">PDF</span>
          <span>Padaria do Largo</span>
        </Floating>
      }
    >
      <span className="mini-tag">{t("figPreReady")}</span>
      {[0, 1, 2, 3, 4].map((row) => (
        <span key={row} className="mini-line">
          <i className={row < 3 ? "mini-ball mini-ball-ok" : "mini-ball"} />
          <i className="mini-dash" style={{ width: `${70 - row * 6}%` }} />
        </span>
      ))}
    </Figure>
  );
}

function ProfilesFigure({ t }: FigureProps) {
  return (
    <Figure
      titulo={t("figHomeTitle")}
      legenda={t("figHomeCaption")}
      window={t("panel.menuDashboard")}
      active={0}
      about={
        <>
          <Floating place="profiles">
            <span className="mini-float-profile">
              <span>{t("figHomeAll")}</span>
              <span>4</span>
            </span>
            {SAMPLE_PROFILES.map(([name, city, active]) => (
              <span key={`${name}-${city}`} className="mini-float-profile" data-active={active ? "true" : "false"}>
                <span>{name}</span>
                <span>{city}</span>
              </span>
            ))}
          </Floating>
          <Cursor place="profiles" />
        </>
      }
    >
      <i className="mini-dash mini-dash-44" data-strong="true" />
      <i className="mini-dash mini-dash-70" />
    </Figure>
  );
}

export async function HomeFigures() {
  const t = await getTranslations("site.home");
  return (
    <div className="home-figures">
      <GridFigure t={t} />
      <ReviewsFigure t={t} />
      <CalendarFigure t={t} />
      <CategoriesFigure t={t} />
      <PreAnalysisFigure t={t} />
      <ProfilesFigure t={t} />
    </div>
  );
}
