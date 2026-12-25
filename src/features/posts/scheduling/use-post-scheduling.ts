"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { cancelScheduleAction, changePostAction, scheduleProfilesAction, schedulePostAction } from "../actions";
import { shortDay, type DropPlan } from "../calendar/calendar-views";
import { apply, type Command, type Post } from "../model";
import { ctaFromFields, sameFields } from "../post-fields";
import type { PublishTarget } from "./schedule-panel";
import type { CalendarSetup, PostCalendarState } from "../calendar/use-post-calendar";

export type PostScheduling = ReturnType<typeof usePostScheduling>;

export function ownBusiness(post: Post | null, { businessId, profiles }: Pick<CalendarSetup, "businessId" | "profiles">): string | null {
  return profiles.find((profile) => profile.id === post?.profileId)?.id ?? businessId;
}

export function usePostScheduling(setup: CalendarSetup, calendar: PostCalendarState) {
  const { canStore, schedules, profiles } = setup;
  const { schedule: agenda, post, fields, setError, setNotice, start, messageOf, applyCommand } = calendar;
  const router = useRouter();
  const t = useTranslations("app.calendario");
  const locale = useLocale();

  function planMove(item: Post, plan: DropPlan) {
    if (!canStore) return;
    if (plan.kind === "move") {
      if (applyCommand({ tipo: "mover", id: item.id, dia: plan.day })) setNotice(t("views.moved", { title: item.titulo, day: shortDay(plan.day, locale) }));
      return;
    }
    const schedule = schedules[item.id];
    setError(null);
    setNotice(null);
    start(async () => {
      const result = await schedulePostAction({ id: item.id, day: plan.day, time: plan.time, timeZone: schedule?.timeZone });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(t("views.rescheduled", { title: item.titulo, day: shortDay(plan.day, locale), time: plan.time }));
      router.refresh();
    });
  }

  function scheduleNow(time: string, timeZone: string, targets: PublishTarget[] = []) {
    if (!post || !canStore) return;
    const many = targets.length > 1 || targets.some((target) => target.title || target.text);
    const profileId = targets[0]?.profileId ?? ownBusiness(post, setup);
    let edit: Command | null = null;
    if (post.fase === "rascunho" && !sameFields(post, fields)) {
      edit = { tipo: "editar", id: post.id, postType: fields.type, titulo: fields.title, texto: fields.text, dia: fields.day, cta: ctaFromFields(fields), imageUrl: fields.imageUrl };
      const edited = apply(agenda, edit);
      if (!edited.ok) {
        setError(messageOf(edited.erro));
        return;
      }
    }
    setError(null);
    setNotice(null);
    start(async () => {
      if (edit) {
        const stored = await changePostAction(edit);
        if (stored.error) {
          setError(stored.error);
          router.refresh();
          return;
        }
      }
      if (many) {
        const result = await scheduleProfilesAction({ id: post.id, time, timeZone, targets });
        if (!result.ok) {
          setError(result.error);
          router.refresh();
          return;
        }
        const nameOf = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? id;
        if (result.failures.length) setError(result.failures.map((failure) => t("schedule.failedFor", { name: nameOf(failure.profileId), reason: failure.reason })).join(" "));
        setNotice(t("schedule.savedMany", { count: result.count }));
        router.refresh();
        return;
      }
      const result = await schedulePostAction({ id: post.id, time, timeZone, ...(profileId ? { profileId } : {}) });
      if (!result.ok) {
        setError(result.error);
        router.refresh();
        return;
      }
      setNotice(t("schedule.saved"));
      router.refresh();
    });
  }

  function cancelNow() {
    if (!post) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const result = await cancelScheduleAction(post.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(t("schedule.cancelled"));
      router.refresh();
    });
  }

  return { planMove, scheduleNow, cancelNow };
}
