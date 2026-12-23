"use client";

import { useTranslations } from "next-intl";

import { BusinessSelect } from "@/features/businesses/business-select";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import { CalendarCard } from "./calendar-card";
import { FillMonth } from "./fill-month";
import { PostWriter } from "./post-writer";
import { usePostCalendar, type CalendarSetup } from "./use-post-calendar";
import { usePostScheduling } from "./use-post-scheduling";

type Defaulted = "imageAi" | "profiles" | "calendarView";

export function PostCalendar({ imageAi = null, profiles = [], calendarView = "month", ...page }: Omit<CalendarSetup, Defaulted> & Partial<Pick<CalendarSetup, Defaulted>>) {
  const setup: CalendarSetup = { ...page, imageAi, profiles, calendarView };
  const { canStore, aviso, aiOn, aiPrice, defaultLanguage, businessId } = setup;
  const t = useTranslations("app.calendario");
  const calendar = usePostCalendar(setup);
  const scheduling = usePostScheduling(setup, calendar);
  const { vista, post, empty, savedZone, error, notice, irPara } = calendar;
  const writing = vista === "escrever";

  return (
    <>
      <PageHeader title={writing ? (post ? t("editPost") : t("newPost")) : t("title")} lede={writing ? undefined : t("subCalendar")}>
        <BusinessSelect />
        {writing ? (
          <button type="button" className="oml-btn2" onClick={() => irPara("calendario", null)}>
            {t("back")}
          </button>
        ) : (
          <>
            <Link className="oml-btn2" href="/app/posts/analyze">
              {t("analyze")}
            </Link>
            <button type="button" className={empty ? "oml-btn2" : "oml-btn"} onClick={() => irPara("escrever", null)}>
              {t("newPost")}
            </button>
          </>
        )}
      </PageHeader>
      {aviso ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {aviso}
        </p>
      ) : null}
      {error ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {notice}
        </p>
      ) : null}
      {!writing && empty && canStore ? (
        <div className="oml-empty" data-posts-empty="">
          <p className="oml-p">{t("emptyLede")}</p>
          <button type="button" className="oml-btn" onClick={() => irPara("escrever", null, true)}>
            {t("writeWithAi")}
          </button>
        </div>
      ) : null}
      {!writing && canStore ? <FillMonth profileId={businessId} aiOn={aiOn} price={aiPrice} imagePrice={imageAi?.price ?? null} defaultLanguage={defaultLanguage} timeZone={savedZone ?? "UTC"} /> : null}

      {!writing ? <CalendarCard setup={setup} calendar={calendar} scheduling={scheduling} /> : <PostWriter setup={setup} calendar={calendar} scheduling={scheduling} />}
    </>
  );
}
