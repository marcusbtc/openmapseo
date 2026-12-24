import type { ReactNode } from "react";

import type { ProposalLanguage } from "@/features/proposals/model";

import type { Translate } from "./copy";
import type { GridBand, Slide } from "./model";

const BAND_ATTR: Record<GridBand, string> = { top: "top", mid: "mid", low: "low", out: "out" };
const BANDS: readonly GridBand[] = ["top", "mid", "low", "out"];

function Title({ children }: { children: ReactNode }) {
  return <h2 className="pr-title">{children}</h2>;
}

type SlideInput = { t: Translate; tp: Translate; language: ProposalLanguage; brandName: string; date: string };

type SlideText = Pick<SlideInput, "t" | "tp" | "brandName" | "date"> & { one: (n: number) => string; whole: (n: number) => string };

type SlideProps<K extends Slide["kind"]> = { slide: Extract<Slide, { kind: K }>; text: SlideText };

function CoverSlide({ slide, text }: SlideProps<"cover">) {
  const { t, brandName, date } = text;
  return (
    <div className="pr-cover" data-kind="cover">
      <p className="pr-kicker">{t("coverKicker")}</p>
      <p className="pr-cover-name">{slide.name}</p>
      {slide.category || slide.city ? <p className="pr-lead">{[slide.category, slide.city].filter(Boolean).join(" · ")}</p> : null}
      <p className="pr-muted">{t("preparedBy", { brand: brandName, date })}</p>
    </div>
  );
}

function RivalsSlide({ slide, text }: SlideProps<"rivals">) {
  const { t, one } = text;
  const most = Math.max(1, ...slide.rows.map((r) => r.reviewCount ?? 0));
  return (
    <div className="pr-body" data-kind="rivals">
      <Title>{t("rivalsTitle")}</Title>
      <ul className="pr-rows">
        {slide.rows.map((row) => (
          <li key={row.name} className="pr-row" data-you={row.you ? "" : undefined}>
            <span className="pr-row-name">
              {row.name}
              {row.you ? <span className="pr-you">{t("you")}</span> : null}
            </span>
            <span className="pr-row-figure">{row.rating === null ? t("noRating") : t("rating", { rating: one(row.rating) })}</span>
            <span className="pr-row-figure">{row.reviewCount === null ? t("noCount") : t("reviewCount", { n: row.reviewCount })}</span>
            <span className="pr-meter" aria-hidden="true">
              <span style={{ width: `${Math.round(((row.reviewCount ?? 0) / most) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HealthSlide({ slide, text }: SlideProps<"health">) {
  const { t, tp } = text;
  return (
    <div className="pr-body pr-split" data-kind="health">
      <div className="pr-score">
        <Title>{t("healthTitle")}</Title>
        <p className="pr-big">
          {slide.score}
          <span className="pr-big-unit">/100</span>
        </p>
        <p className="pr-muted">{t("healthNote")}</p>
      </div>
      {slide.issues.length ? (
        <ol className="pr-list">
          {slide.issues.map((g) => (
            <li key={g.item}>
              <strong>{tp(`items.${g.item}`)}</strong>
              <span className="pr-muted">{t("issueLine", { state: tp(`states.${g.state}`), points: g.pointsLost })}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="pr-lead">{slide.hidden ? t("healthHidden") : t("healthClean")}</p>
      )}
    </div>
  );
}

function GridSlide({ slide, text }: SlideProps<"grid">) {
  const { t, tp, one } = text;
  return (
    <div className="pr-body pr-split" data-kind="grid">
      <div>
        <Title>{t("gridTitle")}</Title>
        {slide.snapshot ? <p className="pr-lead">{t("gridKeyword", { keyword: slide.snapshot.keyword, n: slide.snapshot.size })}</p> : null}
        <ul className="pr-list pr-plain">
          {slide.grids.map((g) => (
            <li key={g.keyword}>{tp("gridLine", { keyword: g.keyword, arp: g.arp === null ? "—" : one(g.arp), solv: g.solv })}</li>
          ))}
        </ul>
        {slide.snapshot ? (
          <ul className="pr-legend">
            {BANDS.map((band) => (
              <li key={band} data-band={BAND_ATTR[band]}>
                {t(`band.${band}`)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {slide.snapshot ? (
        <div className="pr-grid" role="img" aria-label={t("gridAria", { keyword: slide.snapshot.keyword, top: slide.snapshot.cells.filter((c) => c === "top").length, total: slide.snapshot.cells.length })} style={{ gridTemplateColumns: `repeat(${slide.snapshot.size}, 1fr)` }}>
          {slide.snapshot.cells.map((band, i) => (
            <span key={i} data-band={BAND_ATTR[band]} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReviewsSlide({ slide, text }: SlideProps<"reviews">) {
  const { t, one, whole } = text;
  return (
    <div className="pr-body pr-split" data-kind="reviews">
      <div>
        <Title>{t("reviewsTitle")}</Title>
        <p className="pr-lead">{slide.rating === null ? t("youNoRating", { n: slide.count ?? 0 }) : t("youLine", { rating: one(slide.rating), n: slide.count ?? 0 })}</p>
        {slide.answeredPct !== null ? <p className="pr-muted">{t("answered", { pct: slide.answeredPct })}</p> : null}
        {slide.rivals.length ? (
          <ul className="pr-list pr-plain">
            {slide.rivals.map((r) => (
              <li key={r.name}>{r.toPassCount > 0 ? t("rivalPass", { name: r.name, rating: one(r.rating), count: r.reviewCount, n: r.toPassCount }) : t("rivalAhead", { name: r.name, rating: one(r.rating), count: r.reviewCount })}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="pr-score">
        {slide.target !== null && slide.needed !== null ? (
          <>
            <p className="pr-big">{whole(slide.needed)}</p>
            <p className="pr-lead">{t("goal", { n: slide.needed, target: one(slide.target) })}</p>
          </>
        ) : (
          <p className="pr-lead">{t("goalReached")}</p>
        )}
      </div>
    </div>
  );
}

function ActionsSlide({ slide, text }: SlideProps<"actions">) {
  const { t, tp } = text;
  return (
    <div className="pr-body" data-kind="actions">
      <Title>{t("actionsTitle")}</Title>
      <ol className="pr-list pr-steps">
        {slide.actions.length
          ? slide.actions.map((a) => (
              <li key={a.title}>
                <strong>{a.title}</strong>
                <span className="pr-muted">{a.detail}</span>
              </li>
            ))
          : slide.steps.map((s) => (
              <li key={s.key}>
                <strong>{tp(`steps.${s.key}`, s.values)}</strong>
              </li>
            ))}
      </ol>
    </div>
  );
}

function OfferSlide({ slide, text }: SlideProps<"offer">) {
  const { t, tp } = text;
  const o = slide.offer;
  const price = [o.price, o.period].filter(Boolean).join(" ");
  return (
    <div className="pr-body pr-split" data-kind="offer">
      <div>
        <Title>{t("offerTitle")}</Title>
        {o.planName ? <p className="pr-cover-name">{o.planName}</p> : null}
        {price ? <p className="pr-price">{price}</p> : null}
        {o.validUntil ? <p className="pr-muted">{tp("validUntil", { date: o.validUntil })}</p> : null}
      </div>
      <div>
        {o.includes.length ? (
          <ul className="pr-list pr-checks">
            {o.includes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {o.notes ? <p className="pr-lead pr-notes">{o.notes}</p> : null}
      </div>
    </div>
  );
}

export function slideNodes(slides: readonly Slide[], input: SlideInput): ReactNode[] {
  const { t, tp, language, brandName, date } = input;
  const one = (n: number) => n.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const whole = (n: number) => n.toLocaleString(language);
  const text: SlideText = { t, tp, brandName, date, one, whole };
  return slides.map((slide) => {
    switch (slide.kind) {
      case "cover":
        return <CoverSlide slide={slide} text={text} />;
      case "rivals":
        return <RivalsSlide slide={slide} text={text} />;
      case "health":
        return <HealthSlide slide={slide} text={text} />;
      case "grid":
        return <GridSlide slide={slide} text={text} />;
      case "reviews":
        return <ReviewsSlide slide={slide} text={text} />;
      case "actions":
        return <ActionsSlide slide={slide} text={text} />;
      case "offer":
        return <OfferSlide slide={slide} text={text} />;
    }
  });
}
