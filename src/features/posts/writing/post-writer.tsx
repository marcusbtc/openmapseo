"use client";

import { useLocale, useTranslations } from "next-intl";

import { AiPanel } from "./ai-panel";
import { shortDay } from "../calendar/calendar-views";
import type { Post } from "../model";
import { fieldsFromAi } from "../post-fields";
import { PostForm } from "../post-form";
import { PostThumb } from "../images/post-thumb";
import { SchedulePanel } from "../scheduling/schedule-panel";
import type { CalendarSetup, PostCalendarState } from "../calendar/use-post-calendar";
import { ownBusiness, type PostScheduling } from "../scheduling/use-post-scheduling";
import { WriterOnly, useCanWrite } from "@/ui/app/writer";

export function PostWriter({ setup, calendar, scheduling }: { setup: CalendarSetup; calendar: PostCalendarState; scheduling: PostScheduling }) {
  const { canStore, schedules, connected, canSchedule, aiOn, aiPrice, defaultLanguage, profiles } = setup;
  const { post, locked, empty, savedZone, fields, setFields, aiOpen, pending, statusFor } = calendar;
  const { scheduleNow, cancelNow } = scheduling;
  const canWrite = useCanWrite();
  return (
    <div className="ap-write">
      <div className="oml-col ap-write-main">
        <WriterOnly>
          <AiPanel
            profileId={ownBusiness(post, setup)}
            kind={fields.type}
            defaultLanguage={defaultLanguage}
            aiOn={aiOn}
            price={aiPrice}
            open={aiOpen || (!post && empty)}
            disabled={locked || pending || !canStore}
            onDraft={(draft) => setFields((current) => fieldsFromAi(current, draft))}
          />
        </WriterOnly>
        <PostForm setup={setup} calendar={calendar} />
        {post ? (
          <SchedulePanel
            key={`${post.id}-${schedules[post.id]?.state ?? "none"}`}
            status={statusFor(post)}
            schedule={schedules[post.id] ?? null}
            connected={connected}
            canSchedule={canSchedule && canStore && canWrite}
            savedZone={savedZone}
            pending={pending}
            isDraft={post.fase === "rascunho"}
            profiles={profiles}
            ownProfile={ownBusiness(post, setup)}
            onSchedule={scheduleNow}
            onCancel={cancelNow}
          />
        ) : null}
      </div>
      <PostPreview business={previewBusiness(setup, post)} calendar={calendar} />
    </div>
  );
}

export function previewBusiness(setup: Pick<CalendarSetup, "businessId" | "business" | "profiles">, post: Post | null): string {
  const own = ownBusiness(post, setup);
  return setup.profiles.find((profile) => profile.id === own)?.name ?? setup.business;
}

function PostPreview({ business, calendar }: { business: string; calendar: PostCalendarState }) {
  const { texts, fields } = calendar;
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  return (
    <aside className="oml-col ap-preview" aria-label={t("preview")}>
      <p className="oml-k">{t("preview")}</p>
      <article className="oml-card ap-preview-card">
        <span className="ap-preview-head">
          <span className="oml-av" aria-hidden="true">
            {business.trim().charAt(0).toUpperCase()}
          </span>
          <span>
            <strong>{business}</strong>
            <span className="oml-s">{[texts.type[fields.type], fields.day ? shortDay(fields.day, locale) : null].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
        <PostThumb post={{ tipo: fields.type, imageUrl: fields.imageUrl ?? undefined }} />
        <span className="oml-h3">{fields.title || t("previewTitle")}</span>
        <p className="oml-p ap-preview-text">{fields.text || t("previewText")}</p>
        {fields.ctaType !== "nenhum" ? <span className="ap-preview-cta">{texts.cta[fields.ctaType]}</span> : null}
      </article>
    </aside>
  );
}
