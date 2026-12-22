"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { cancelScheduleAction, scheduleProfilesAction, schedulePostAction, storePosts } from "./actions";
import { shortDay, type DropPlan } from "./calendar-views";
import { apply, type Post } from "./model";
import { ctaFromFields, sameFields } from "./post-fields";
import type { PublishTarget } from "./schedule-panel";
import type { CalendarSetup, PostCalendarState } from "./use-post-calendar";

export type PostScheduling = ReturnType<typeof usePostScheduling>;

export function usePostScheduling({ canStore, schedules, profiles }: CalendarSetup, calendar: PostCalendarState) {
  const { agenda, post, fields, setError, setNotice, start, messageOf, applyCommand } = calendar;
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
        setError(result.erro);
        return;
      }
      setNotice(t("views.rescheduled", { title: item.titulo, day: shortDay(plan.day, locale), time: plan.time }));
      router.refresh();
    });
  }

  function scheduleNow(time: string, timeZone: string, targets: PublishTarget[] = []) {
    if (!post || !canStore) return;
    const ownProfile = post.profileId ?? profiles[0]?.id ?? null;
    const many = targets.length > 1 || targets.some((target) => target.profileId !== ownProfile || target.title || target.text);
    let next = agenda;
    if (post.fase === "rascunho" && !sameFields(post, fields)) {
      const edited = apply(agenda, { tipo: "editar", id: post.id, postType: fields.tipo, titulo: fields.titulo, texto: fields.texto, dia: fields.dia, cta: ctaFromFields(fields), imageUrl: fields.imageUrl });
      if (!edited.ok) {
        setError(messageOf(edited.erro));
        return;
      }
      next = edited.agenda;
    }
    setError(null);
    setNotice(null);
    start(async () => {
      if (next !== agenda) {
        const stored = await storePosts(next);
        if (stored.erro) {
          setError(stored.erro);
          return;
        }
      }
      if (many) {
        const result = await scheduleProfilesAction({ id: post.id, time, timeZone, targets });
        if (!result.ok) {
          setError(result.erro);
          router.refresh();
          return;
        }
        const nameOf = (id: string) => profiles.find((profile) => profile.id === id)?.name ?? id;
        if (result.failures.length) setError(result.failures.map((failure) => t("schedule.failedFor", { name: nameOf(failure.profileId), reason: failure.reason })).join(" "));
        setNotice(t("schedule.savedMany", { count: result.count }));
        router.refresh();
        return;
      }
      const result = await schedulePostAction({ id: post.id, time, timeZone });
      if (!result.ok) {
        setError(result.erro);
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
        setError(result.erro);
        return;
      }
      setNotice(t("schedule.cancelled"));
      router.refresh();
    });
  }

  return { planMove, scheduleNow, cancelNow };
}
