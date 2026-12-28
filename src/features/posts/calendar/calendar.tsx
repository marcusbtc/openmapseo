"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";

import { BusinessSelect } from "@/features/businesses/business-select";
import Link from "@/ui/app/link";
import { useCanOpen } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";
import { WriterOnly } from "@/ui/app/writer";

import { CalendarCard } from "./calendar-card";
import { CreateCard } from "../create-card";
import { FillMonth } from "./fill-month";
import { postsOverview } from "../overview";
import { PostWriter } from "../writing/post-writer";
import { PostsHero } from "../posts-hero";
import { usePostCalendar, type CalendarSetup } from "./use-post-calendar";
import { usePostScheduling } from "../scheduling/use-post-scheduling";

type Defaulted = "imageAi" | "profiles" | "calendarView";

export function PostCalendar({ imageAi = null, profiles = [], calendarView = "month", ...page }: Omit<CalendarSetup, Defaulted> & Partial<Pick<CalendarSetup, Defaulted>>) {
  const setup: CalendarSetup = { ...page, imageAi, profiles, calendarView };
  const { canStore, notice: pageNotice, aiOn, aiPrice, defaultLanguage, businessId, connected, today } = setup;
  const t = useTranslations("app.calendario");
  const calendar = usePostCalendar(setup);
  const scheduling = usePostScheduling(setup, calendar);
  const fill = useRef<HTMLDialogElement>(null);
  const { view, schedule, post, empty, savedZone, statusFor, error, notice, setNotice, goTo } = calendar;
  const writing = view === "escrever";
  const mayConnect = useCanOpen()("/app/connections");
  const overview = postsOverview({ posts: schedule.posts, statusFor, today, connected: connected || !mayConnect });
  const openFill = () => fill.current?.showModal();

  return (
    <>
      <PageHeader title={writing ? (post ? t("editPost") : t("newPost")) : t("title")} lede={writing ? undefined : t("subCalendar")}>
        <BusinessSelect />
        {writing ? (
          <button type="button" className="oml-btn2" onClick={() => goTo("calendario", null)}>
            {t("back")}
          </button>
        ) : (
          <>
            <Link className="oml-btn3" href="/app/posts/analyze">
              {t("analyze")}
            </Link>
            <WriterOnly>
              <button type="button" className="oml-btn2" onClick={() => goTo("escrever", null)}>
                {t("newPost")}
              </button>
            </WriterOnly>
          </>
        )}
      </PageHeader>
      {pageNotice ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {pageNotice}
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
      {!writing && canStore ? (
        <>
          <PostsHero setup={setup} calendar={calendar} overview={overview} onFill={openFill} />
          <WriterOnly>
            <CreateCard setup={setup} calendar={calendar} onFill={openFill} />
          </WriterOnly>
          {aiOn ? <FillMonth dialog={fill} onDone={setNotice} profileId={businessId} price={aiPrice} imagePrice={imageAi?.price ?? null} defaultLanguage={defaultLanguage} timeZone={savedZone ?? "UTC"} /> : null}
        </>
      ) : null}
      {writing ? <PostWriter setup={setup} calendar={calendar} scheduling={scheduling} /> : empty && canStore ? null : <CalendarCard setup={setup} calendar={calendar} scheduling={scheduling} />}
    </>
  );
}
