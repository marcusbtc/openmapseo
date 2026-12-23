"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { withBusiness } from "@/features/businesses/address";

import { changePostAction } from "./actions";
import type { WritingLanguage } from "./ai-writer";
import { calendarHref, hrefVista, shortDay, type CalendarView, type Vista } from "./calendar-views";
import type { ImagePromptParts } from "./image-prompt";
import { apply, TEXT_LIMIT, TITLE_LIMIT, type Agenda, type Command, type Post, type PostErrorCode, type PostTexts } from "./model";
import { ctaFromFields, fieldsOf, newId, type Fields } from "./post-fields";
import { statusOf, type PostStatus, type Publication, type ScheduleView } from "./schedule-rules";

export type CalendarSetup = {
  initialSchedule: Agenda;
  canStore: boolean;
  mes: string;
  hoje: string;
  businessId: string | null;
  business: string;
  aviso: string | null;
  initialView: Vista;
  initialId: string | null;
  schedules: Record<string, ScheduleView>;
  publications: Record<string, Publication>;
  connected: boolean;
  canSchedule: boolean;
  aiOn: boolean;
  aiPrice: number;
  imageAi: { price: number; parts: ImagePromptParts } | null;
  defaultLanguage: WritingLanguage;
  profiles: Array<{ id: string; name: string }>;
  calendarView: CalendarView;
  focusDay?: string;
};

export type PostCalendarState = ReturnType<typeof usePostCalendar>;

export function usePostCalendar({ initialSchedule, canStore, mes, hoje, initialView, initialId, businessId, schedules, publications, calendarView, focusDay }: CalendarSetup) {
  const router = useRouter();
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const texts: PostTexts = {
    locale,
    tipo: { novidade: t("type.novidade"), oferta: t("type.oferta"), evento: t("type.evento") },
    cta: { nenhum: t("cta.nenhum"), ligar: t("cta.ligar"), saber_mais: t("cta.saber_mais"), reservar: t("cta.reservar"), pedir: t("cta.pedir") },
    aprovado: t("a11yApproved"),
    rascunho: t("a11yDraft"),
  };
  const messageOf = (code: PostErrorCode) => t(`err.${code}`, { max: code === "titulo" ? TITLE_LIMIT : TEXT_LIMIT });
  const defaultDay = hoje.startsWith(mes) ? hoje : `${mes}-01`;
  const initialPost = initialId ? initialSchedule.posts.find((item) => item.id === initialId) ?? null : null;
  const [agenda, setAgenda] = useState(initialSchedule);
  const [base, setBase] = useState(initialSchedule);
  const [vista, setVista] = useState<Vista>(initialView);
  const [layoutMode, setLayoutMode] = useState<"auto" | "calendar" | "agenda">("auto");
  const [isNarrow, setIsNarrow] = useState(false);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [chosen, setPreferred] = useState<string | null>(initialPost?.id ?? null);
  const [fields, setFields] = useState<Fields>(() => fieldsOf(initialPost, defaultDay));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [pending, start] = useTransition();
  if (base !== initialSchedule) {
    setBase(initialSchedule);
    setAgenda(initialSchedule);
  }

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setIsNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const currentPosts = useRef(agenda.posts);
  useEffect(() => {
    currentPosts.current = agenda.posts;
  }, [agenda.posts]);
  useEffect(() => {
    function onBack() {
      const q = new URLSearchParams(window.location.search);
      const id = q.get("id");
      const target = id ? currentPosts.current.find((item) => item.id === id) ?? null : null;
      setVista(q.get("ver") === "escrever" ? "escrever" : "calendario");
      setPreferred(target?.id ?? null);
      setFields(fieldsOf(target, defaultDay));
      setError(null);
    }
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [defaultDay]);

  const post = agenda.posts.find((item) => item.id === chosen) ?? null;
  const locked = post?.fase === "aprovado";
  const statusFor = (item: Post): PostStatus => statusOf(item, schedules[item.id] ?? null, publications[item.id] ?? null);
  const statusLabel = (status: PostStatus) => t(`status.${status}`);
  const pieceName = (item: Post) => `${item.titulo}. ${texts.tipo[item.tipo]}, ${statusLabel(statusFor(item))}, ${shortDay(item.dia, locale)}`;
  const empty = agenda.posts.length === 0;
  const savedZone = agenda.timeZone ?? null;

  function irPara(proxima: Vista, id: string | null, openAi = false) {
    const target = id ? agenda.posts.find((item) => item.id === id) ?? null : null;
    setVista(proxima);
    setPreferred(target?.id ?? null);
    setFields(fieldsOf(target, defaultDay));
    setError(null);
    setNotice(null);
    setAiOpen(openAi);
    const href = proxima === "calendario" && calendarView !== "month" ? calendarHref(calendarView, focusDay ?? defaultDay) : hrefVista(proxima, mes, target?.id ?? null);
    window.history.pushState(null, "", withBusiness(href, businessId));
    window.scrollTo({ top: 0 });
  }

  function persist(command: Command) {
    if (!canStore) return;
    start(async () => {
      const stored = await changePostAction(command);
      if (stored.erro) setError(stored.erro);
      router.refresh();
    });
  }

  function applyCommand(command: Command): Agenda | null {
    const result = apply(agenda, command);
    if (!result.ok) {
      setError(messageOf(result.erro));
      return null;
    }
    setAgenda(result.agenda);
    setError(null);
    persist(command);
    return result.agenda;
  }

  function keep(event: FormEvent) {
    event.preventDefault();
    const cta = ctaFromFields(fields);
    if (!post) {
      const id = newId();
      const proxima = applyCommand({
        tipo: "criar",
        id,
        postType: fields.tipo,
        titulo: fields.titulo,
        texto: fields.texto,
        dia: fields.dia,
        cta,
        ...(businessId ? { profileId: businessId } : {}),
        ...(fields.imageUrl ? { imageUrl: fields.imageUrl } : {}),
      });
      if (!proxima) return;
      setPreferred(id);
      window.history.replaceState(null, "", withBusiness(hrefVista("escrever", mes, id), businessId));
      return;
    }
    applyCommand({
      tipo: "editar",
      id: post.id,
      postType: fields.tipo,
      titulo: fields.titulo,
      texto: fields.texto,
      dia: fields.dia,
      cta,
      imageUrl: fields.imageUrl,
    });
  }

  function remove(id: string) {
    const proxima = applyCommand({ tipo: "apagar", id });
    if (!proxima) return;
    setPreferred(null);
    setFields(fieldsOf(null, defaultDay));
    window.history.replaceState(null, "", withBusiness(hrefVista("escrever", mes, null), businessId));
  }

  return { texts, defaultDay, agenda, vista, layoutMode, setLayoutMode, isNarrow, dropDay, setDropDay, post, locked, empty, savedZone, fields, setFields, error, setError, notice, setNotice, aiOpen, pending, start, messageOf, statusFor, statusLabel, pieceName, irPara, applyCommand, keep, remove };
}
