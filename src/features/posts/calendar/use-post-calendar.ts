"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { withBusiness } from "@/ui/app/business-address";
import { useWork } from "@/ui/state/use-work";
import { useCanWrite } from "@/ui/app/writer";
import { say } from "@/ui/state/signals";

import { changePostAction } from "../actions";
import type { WritingLanguage } from "../ai-writer";
import { calendarHref, viewHref, shortDay, type CalendarView, type PostsView } from "./calendar-views";
import type { LibraryImage } from "../images/image-library";
import { apply, TEXT_LIMIT, TITLE_LIMIT, type PostSchedule, type Command, type Post, type PostErrorCode, type PostTexts } from "../model";
import { ctaFromFields, fieldsOf, newId, type Fields } from "../post-fields";
import { statusOf, type PostStatus, type Publication, type ScheduleView } from "../schedule-rules";

export type ImageStudioSetup = { price: number; logoUrl: string | null; references: string[]; library: LibraryImage[] };

export type CalendarSetup = {
  initialSchedule: PostSchedule;
  canStore: boolean;
  month: string;
  today: string;
  businessId: string | null;
  business: string;
  notice: string | null;
  initialView: PostsView;
  initialId: string | null;
  schedules: Record<string, ScheduleView>;
  publications: Record<string, Publication>;
  connected: boolean;
  canSchedule: boolean;
  aiOn: boolean;
  aiPrice: number;
  imageAi: ImageStudioSetup | null;
  defaultLanguage: WritingLanguage;
  profiles: Array<{ id: string; name: string }>;
  calendarView: CalendarView;
  focusDay?: string;
};

export type PostCalendarState = ReturnType<typeof usePostCalendar>;

export function usePostCalendar({ initialSchedule, canStore, month, today, initialView, initialId, businessId, schedules, publications, calendarView, focusDay }: CalendarSetup) {
  const router = useRouter();
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const texts: PostTexts = {
    locale,
    type: { novidade: t("type.novidade"), oferta: t("type.oferta"), evento: t("type.evento") },
    cta: { nenhum: t("cta.nenhum"), ligar: t("cta.ligar"), saber_mais: t("cta.saber_mais"), reservar: t("cta.reservar"), pedir: t("cta.pedir") },
    approved: t("a11yApproved"),
    draft: t("a11yDraft"),
  };
  const messageOf = (code: PostErrorCode) => t(`err.${code}`, { max: code === "titulo" ? TITLE_LIMIT : TEXT_LIMIT });
  const defaultDay = today.startsWith(month) ? today : `${month}-01`;
  const initialPost = initialId ? initialSchedule.posts.find((item) => item.id === initialId) ?? null : null;
  const [schedule, setSchedule] = useState(initialSchedule);
  const [base, setBase] = useState(initialSchedule);
  const [view, setView] = useState<PostsView>(initialView);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [chosen, setPreferred] = useState<string | null>(initialPost?.id ?? null);
  const [fields, setFields] = useState<Fields>(() => fieldsOf(initialPost, defaultDay));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const canWrite = useCanWrite();
  const [pending, start] = useWork();
  if (base !== initialSchedule) {
    setBase(initialSchedule);
    setSchedule(initialSchedule);
  }

  const currentPosts = useRef(schedule.posts);
  useEffect(() => {
    currentPosts.current = schedule.posts;
  }, [schedule.posts]);
  useEffect(() => {
    function onBack() {
      const q = new URLSearchParams(window.location.search);
      const id = q.get("id");
      const target = id ? currentPosts.current.find((item) => item.id === id) ?? null : null;
      setView(q.get("ver") === "escrever" ? "escrever" : "calendario");
      setPreferred(target?.id ?? null);
      setFields(fieldsOf(target, defaultDay));
      setError(null);
    }
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [defaultDay]);

  const post = schedule.posts.find((item) => item.id === chosen) ?? null;
  const locked = !canWrite || post?.fase === "aprovado";
  const statusFor = (item: Post): PostStatus => statusOf(item, schedules[item.id] ?? null, publications[item.id] ?? null);
  const statusLabel = (status: PostStatus) => t(`status.${status}`);
  const pieceName = (item: Post) => `${item.titulo}. ${texts.type[item.tipo]}, ${statusLabel(statusFor(item))}, ${shortDay(item.dia, locale)}`;
  const empty = schedule.posts.length === 0;
  const savedZone = schedule.timeZone ?? null;

  function goTo(next: PostsView, id: string | null, { ai = false, image = false, day }: { ai?: boolean; image?: boolean; day?: string } = {}) {
    const target = id ? schedule.posts.find((item) => item.id === id) ?? null : null;
    setView(next);
    setPreferred(target?.id ?? null);
    setFields(fieldsOf(target, day ?? defaultDay));
    setError(null);
    setNotice(null);
    setAiOpen(ai);
    setStudioOpen(image);
    const href = next === "calendario" && calendarView !== "month" ? calendarHref(calendarView, focusDay ?? defaultDay) : viewHref(next, month, target?.id ?? null);
    window.history.pushState(null, "", withBusiness(href, businessId));
    window.scrollTo({ top: 0 });
  }

  function persist(command: Command, before: PostSchedule) {
    start(async () => {
      const stored = await changePostAction(command);
      if (stored.error) setError(stored.error);
      else if (command.tipo === "criar" || command.tipo === "editar") say(t("draftSaved"));
      router.refresh();
    }, () => setSchedule(before));
  }

  function applyCommand(command: Command): PostSchedule | null {
    if (!canStore) {
      setError(t("unreadable"));
      return null;
    }
    const result = apply(schedule, command);
    if (!result.ok) {
      setError(messageOf(result.error));
      return null;
    }
    setSchedule(result.schedule);
    setError(null);
    persist(command, schedule);
    return result.schedule;
  }

  function keep(event: FormEvent) {
    event.preventDefault();
    const cta = ctaFromFields(fields);
    if (!post) {
      const id = newId();
      const next = applyCommand({
        tipo: "criar",
        id,
        postType: fields.type,
        titulo: fields.title,
        texto: fields.text,
        dia: fields.day,
        cta,
        ...(businessId ? { profileId: businessId } : {}),
        ...(fields.imageUrl ? { imageUrl: fields.imageUrl } : {}),
      });
      if (!next) return;
      setPreferred(id);
      window.history.replaceState(null, "", withBusiness(viewHref("escrever", month, id), businessId));
      return;
    }
    applyCommand({
      tipo: "editar",
      id: post.id,
      postType: fields.type,
      titulo: fields.title,
      texto: fields.text,
      dia: fields.day,
      cta,
      imageUrl: fields.imageUrl,
    });
  }

  function remove(id: string) {
    const next = applyCommand({ tipo: "apagar", id });
    if (!next) return;
    setPreferred(null);
    setFields(fieldsOf(null, defaultDay));
    window.history.replaceState(null, "", withBusiness(viewHref("escrever", month, null), businessId));
  }

  return { texts, defaultDay, schedule, view, dropDay, setDropDay, post, locked, empty, savedZone, fields, setFields, error, setError, notice, setNotice, aiOpen, studioOpen, pending, start, messageOf, statusFor, statusLabel, pieceName, goTo, applyCommand, keep, remove };
}
