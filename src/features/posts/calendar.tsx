"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition, type DragEvent, type FormEvent } from "react";

import { PageHeader } from "@/ui/app/page-header";
import {
  apply,
  gradeDoMes,
  TEXT_LIMIT,
  TITLE_LIMIT,
  postsDoMes,
  type Agenda,
  type PostErrorCode,
  type Command,
  type Post,
  type PostTexts,
  type PostKind,
  POST_KIND_ATTR,
} from "@/features/posts/model";

import { cancelScheduleAction, scheduleProfilesAction, schedulePostAction, storePosts } from "./actions";
import { AiPanel } from "./ai-panel";
import { CalendarBoard } from "./calendar-board";
import { calendarHref, CALENDAR_VIEWS, shiftDay, type CalendarView, type DropPlan } from "./calendar-views";
import { ImagePicker } from "./image-picker";
import type { AiPost, WritingLanguage } from "./ai-writer";
import { FillMonth } from "./fill-month";
import { composeImagePrompt, imageSubject, type ImagePromptParts } from "./image-prompt";
import { statusOf, type PostStatus, type Publication, type ScheduleView } from "./schedule-rules";
import { SchedulePanel, type PublishTarget } from "./schedule-panel";
import { StatusChip, StatusIcon } from "./status-chip";

const KINDS: PostKind[] = ["novidade", "oferta", "evento"];
const BUTTONS = ["nenhum", "ligar", "saber_mais", "reservar", "pedir"] as const;

export type Vista = "calendario" | "escrever";

type Fields = {
  tipo: PostKind;
  titulo: string;
  texto: string;
  dia: string;
  ctaType: (typeof BUTTONS)[number];
  ctaUrl: string;
  imageUrl: string | null;
};

function addMes(mes: string, n: number): string {
  const [year, monthNumber] = mes.split("-").map(Number);
  const data = new Date(Date.UTC(year, monthNumber - 1 + n, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}`;
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `p${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function fieldsOf(post: Post | null, day: string): Fields {
  if (!post) return { tipo: "novidade", titulo: "", texto: "", dia: day, ctaType: "nenhum", ctaUrl: "", imageUrl: null };
  return {
    tipo: post.tipo,
    titulo: post.titulo,
    texto: post.texto,
    dia: post.dia,
    ctaType: post.cta.tipo,
    ctaUrl: post.cta.tipo === "saber_mais" || post.cta.tipo === "reservar" || post.cta.tipo === "pedir" ? post.cta.url : "",
    imageUrl: post.imageUrl ?? null,
  };
}

function ctaFromFields(fields: Fields): { tipo: string; url?: string } {
  return fields.ctaType === "nenhum" || fields.ctaType === "ligar" ? { tipo: fields.ctaType } : { tipo: fields.ctaType, url: fields.ctaUrl };
}

function shortDay(day: string, locale: string): string {
  const [year, mes, d] = day.split("-").map(Number);
  if (!year || !mes || !d) return day;
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(Date.UTC(year, mes - 1, d)));
}

function weekdays(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2023, 0, 1 + index))));
}

function fieldsFromAi(fields: Fields, draft: AiPost): Fields {
  return { ...fields, titulo: draft.titulo, texto: draft.texto, ctaType: draft.cta.tipo, ctaUrl: "url" in draft.cta ? draft.cta.url : fields.ctaUrl };
}

function sameFields(post: Post, fields: Fields): boolean {
  const current = fieldsOf(post, post.dia);
  return current.tipo === fields.tipo && current.titulo === fields.titulo && current.texto === fields.texto && current.dia === fields.dia && current.ctaType === fields.ctaType && current.ctaUrl === fields.ctaUrl && current.imageUrl === fields.imageUrl;
}

function hrefVista(vista: Vista, mes: string, id: string | null): string {
  const q = new URLSearchParams();
  q.set("mes", mes);
  if (vista === "escrever") {
    q.set("ver", "escrever");
    if (id) q.set("id", id);
  }
  return `/app/posts?${q}`;
}

export function PostCalendar({
  initialSchedule,
  canStore,
  mes,
  hoje,
  business,
  aviso,
  initialView,
  initialId,
  schedules,
  publications,
  connected,
  canSchedule,
  aiOn,
  aiPrice,
  imageAi = null,
  defaultLanguage,
  profiles = [],
  calendarView = "month",
  focusDay,
}: {
  initialSchedule: Agenda;
  canStore: boolean;
  mes: string;
  hoje: string;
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
  imageAi?: { price: number; parts: ImagePromptParts } | null;
  defaultLanguage: WritingLanguage;
  profiles?: Array<{ id: string; name: string }>;
  calendarView?: CalendarView;
  focusDay?: string;
}) {
  const router = useRouter();
  const t = useTranslations("app.calendario");
  const tg = useTranslations("app.postagensGoogle");
  const tp = useTranslations("app.posts");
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

  const grade = gradeDoMes(mes);
  const doMes = postsDoMes(agenda.posts, mes);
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
    window.history.pushState(null, "", proxima === "calendario" && calendarView !== "month" ? calendarHref(calendarView, focusDay ?? defaultDay) : hrefVista(proxima, mes, target?.id ?? null));
    window.scrollTo({ top: 0 });
  }

  function persist(proxima: Agenda) {
    if (!canStore) return;
    start(async () => {
      const stored = await storePosts(proxima);
      if (stored.erro) {
        setError(stored.erro);
        return;
      }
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
    persist(result.agenda);
    return result.agenda;
  }

  function release(day: string) {
    return {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        if (dropDay !== day) setDropDay(day);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropDay((current) => (current === day ? null : current));
        }
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDropDay(null);
        const id = event.dataTransfer.getData("text/plain");
        if (id) applyCommand({ tipo: "mover", id, dia: day });
      },
    };
  }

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
        ...(fields.imageUrl ? { imageUrl: fields.imageUrl } : {}),
      });
      if (!proxima) return;
      setPreferred(id);
      window.history.replaceState(null, "", hrefVista("escrever", mes, id));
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

  const first = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1, 1));
  const focus = focusDay ?? defaultDay;
  const week = calendarView === "week" ? [shiftDay(focus, -new Date(`${focus}T00:00:00Z`).getUTCDay()), shiftDay(focus, 6 - new Date(`${focus}T00:00:00Z`).getUTCDay())] : null;
  const periodTitle =
    calendarView === "month"
      ? new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }).format(first)
      : week
        ? new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).formatRange(new Date(`${week[0]}T00:00:00Z`), new Date(`${week[1]}T00:00:00Z`)).replace(/\s+/g, " ")
        : new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${focus}T00:00:00Z`));
  const showsToday = calendarView === "month" ? mes === hoje.slice(0, 7) : calendarView === "week" ? Boolean(week && week[0] <= hoje && hoje <= week[1]) : focus === hoje;
  const writing = vista === "escrever";

  const trailing = grade ? (7 - ((grade.empty + grade.dias.length) % 7)) % 7 : 0;

  return (
    <>
      <PageHeader title={writing ? (post ? t("editPost") : t("newPost")) : t("title")} lede={writing ? undefined : t("subCalendar")}>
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
      {!writing && canStore ? <FillMonth aiOn={aiOn} price={aiPrice} imagePrice={imageAi?.price ?? null} defaultLanguage={defaultLanguage} timeZone={savedZone ?? "UTC"} /> : null}

      {!writing ? (
        <section className="oml-card ap-cal" data-view-mode={layoutMode} aria-label={t("titleCalendar")}>
          <nav className="oml-seg ap-views" aria-label={t("views.label")}>
            {CALENDAR_VIEWS.map((view) => (
              <Link key={view} href={calendarHref(view, view === "month" ? `${mes}-01` : focus)} scroll={false} aria-current={calendarView === view ? "page" : undefined}>
                {t(`views.${view}`)}
              </Link>
            ))}
          </nav>
          <div className="oml-row oml-sp ap-cal-toolbar">
            <div className="oml-row ap-cal-month">
              <Link href={calendarView === "month" ? hrefVista("calendario", addMes(mes, -1), null) : calendarHref(calendarView, shiftDay(focus, calendarView === "week" ? -7 : -1))} className="oml-btn3 ap-arrow" aria-label={t(calendarView === "month" ? "prevMonth" : calendarView === "week" ? "views.prevWeek" : "views.prevDay")} scroll={false}>
                <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              <h2 className="oml-h2 ap-cal-title">{periodTitle}</h2>
              <Link href={calendarView === "month" ? hrefVista("calendario", addMes(mes, 1), null) : calendarHref(calendarView, shiftDay(focus, calendarView === "week" ? 7 : 1))} className="oml-btn3 ap-arrow" aria-label={t(calendarView === "month" ? "nextMonth" : calendarView === "week" ? "views.nextWeek" : "views.nextDay")} scroll={false}>
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
              </Link>
              {!showsToday ? (
                <Link href={calendarView === "month" ? "/app/posts" : calendarHref(calendarView, hoje)} className="oml-btn3 oml-sm" scroll={false}>
                  {t("today")}
                </Link>
              ) : null}
            </div>
            <div className="oml-row ap-cal-controls">
              {calendarView === "month" ? (
                <div className="oml-seg" role="group" aria-label={t("titleCalendar")}>
                  <button
                    type="button"
                    aria-pressed={layoutMode === "calendar" || (layoutMode === "auto" && !isNarrow)}
                    onClick={() => setLayoutMode("calendar")}
                  >
                    {tp("viewCalendar")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={layoutMode === "agenda" || (layoutMode === "auto" && isNarrow)}
                    onClick={() => setLayoutMode("agenda")}
                  >
                    {tp("viewAgenda")}
                  </button>
                </div>
              ) : null}
              <div className="oml-row ap-cal-legend">
                {calendarView === "month" ? <span>{t("postsThisMonth", { count: doMes.length })}</span> : null}
                <ul className="oml-row" aria-label={t("legend")}>
                  {KINDS.map((kind) => (
                    <li key={kind} className="ap-type" data-type={POST_KIND_ATTR[kind]}>
                      {texts.tipo[kind]}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          {calendarView === "month" ? (
            <div className="ap-cal-view-grid">
              <div className="ap-cal-grid">
                {weekdays(locale).map((day) => (
                  <span key={day} className="oml-s ap-cal-week">
                    {day}
                  </span>
                ))}
                {grade ? Array.from({ length: grade.empty }, (_, index) => <div key={`vazio-${index}`} className="ap-cal-blank" />) : null}
                {grade?.dias.map((day) => {
                  const posts = doMes.filter((item) => item.dia === day);
                  return (
                    <div
                      key={day}
                      className="ap-cal-day"
                      data-today={day === hoje ? "true" : undefined}
                      data-past={day < hoje ? "true" : undefined}
                      data-drop-target={dropDay === day ? "true" : undefined}
                      {...release(day)}
                    >
                      <span className="oml-mono ap-cal-num">{Number(day.slice(8))}</span>
                      {posts.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="ap-piece"
                          data-type={POST_KIND_ATTR[item.tipo]}
                          data-phase={item.fase}
                          data-status={statusFor(item)}
                          draggable={item.fase === "rascunho"}
                          aria-label={pieceName(item)}
                          onDragStart={(event) => {
                            event.dataTransfer.setData("text/plain", item.id);
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => setDropDay(null)}
                          onClick={() => irPara("escrever", item.id)}
                        >
                          <span className="ap-piece-dot" data-status={statusFor(item)} aria-hidden="true" />
                          <StatusIcon status={statusFor(item)} />
                          <span className="ap-piece-title">{item.titulo}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
                {Array.from({ length: trailing }, (_, index) => (
                  <div key={`fim-${index}`} className="ap-cal-blank" />
                ))}
              </div>
              <p className="oml-s">{t("dragHint")}</p>
            </div>
          ) : (
            <>
              <div className="ap-board-scroll">
                <CalendarBoard
                  view={calendarView}
                  focusDay={focus}
                  today={hoje}
                  locale={locale}
                  posts={agenda.posts}
                  schedules={schedules}
                  statusFor={statusFor}
                  pieceName={pieceName}
                  texts={{ allDay: t("views.allDay"), dayLink: (label) => t("views.openDay", { day: label }), slot: (label) => t("views.slot", { slot: label }), empty: t("views.emptyDay") }}
                  onOpen={(id) => irPara("escrever", id)}
                  onPlan={planMove}
                />
              </div>
              <p className="oml-s">{t("views.dragHint")}</p>
            </>
          )}
          <div className="oml-col ap-month-list">
            <h3 className="oml-h3">{t("monthList")}</h3>
            {doMes.length ? (
              <ul className="ap-month-items">
                {doMes.map((item) => {
                  const status = statusFor(item);
                  return (
                    <li key={item.id}>
                      <button type="button" className="ap-month-item" data-type={POST_KIND_ATTR[item.tipo]} onClick={() => irPara("escrever", item.id)}>
                        <span className="oml-mono ap-month-day" data-today={item.dia === hoje ? "true" : undefined}>
                          {shortDay(item.dia, locale)}
                        </span>
                        <span className="ap-month-main">
                          <span className="ap-month-title">{item.titulo}</span>
                          <span className="ap-month-meta">
                            <span className="ap-type">{texts.tipo[item.tipo]}</span>
                            {item.profileId && profiles.length > 1 ? <span className="ap-month-profile">{t("schedule.profileTag", { name: profiles.find((profile) => profile.id === item.profileId)?.name ?? "" })}</span> : null}
                          </span>
                        </span>
                        <StatusChip status={status} label={statusLabel(status)} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="oml-s">{t("monthListEmpty")}</p>
            )}
          </div>
        </section>
      ) : (
        <div className="ap-write">
          <div className="oml-col ap-write-main">
            <AiPanel
              kind={fields.tipo}
              defaultLanguage={defaultLanguage}
              aiOn={aiOn}
              price={aiPrice}
              open={aiOpen || (!post && empty)}
              disabled={locked || pending || !canStore}
              onDraft={(draft) => setFields((current) => fieldsFromAi(current, draft))}
            />
            <form className="oml-card" aria-label={post ? t("editPost") : t("newPost")} onSubmit={keep}>
              <div className="oml-row oml-sp">
                {post ? <StatusChip status={statusFor(post)} label={statusLabel(statusFor(post))} /> : <span className="oml-tag">{t("newDraft")}</span>}
                <span className="oml-s" aria-live="polite">
                  {pending ? t("saving") : locked ? t("reopenToEdit") : null}
                </span>
              </div>
              <div className="oml-seg ap-types" role="group" aria-label={t("postType")}>
                {KINDS.map((kind) => (
                  <button key={kind} type="button" aria-pressed={fields.tipo === kind} disabled={locked} onClick={() => setFields({ ...fields, tipo: kind })}>
                    {texts.tipo[kind]}
                  </button>
                ))}
              </div>
              <label className="oml-lb">
                {t("fieldTitle")}
                <input className="oml-in" value={fields.titulo} maxLength={TITLE_LIMIT} disabled={locked} onChange={(event) => setFields({ ...fields, titulo: event.target.value })} required />
                <span className="oml-hint oml-mono">
                  {fields.titulo.length}/{TITLE_LIMIT}
                </span>
              </label>
              <label className="oml-lb">
                {t("fieldText")}
                <textarea className="oml-in" rows={5} value={fields.texto} maxLength={TEXT_LIMIT} disabled={locked} onChange={(event) => setFields({ ...fields, texto: event.target.value })} required />
                <span className="oml-hint oml-mono">
                  {fields.texto.length}/{TEXT_LIMIT}
                </span>
              </label>
              <div className="ap-two">
                <label className="oml-lb">
                  {t("fieldDay")}
                  <input className="oml-in" type="date" value={fields.dia} disabled={locked} onChange={(event) => setFields({ ...fields, dia: event.target.value })} required />
                </label>
                <label className="oml-lb">
                  {t("fieldButton")}
                  <select
                    className="oml-in"
                    value={fields.ctaType}
                    disabled={locked}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "nenhum" || value === "ligar" || value === "saber_mais" || value === "reservar" || value === "pedir") {
                        setFields({ ...fields, ctaType: value });
                      }
                    }}
                  >
                    {BUTTONS.map((button) => (
                      <option key={button} value={button}>
                        {texts.cta[button]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {fields.ctaType === "saber_mais" || fields.ctaType === "reservar" || fields.ctaType === "pedir" ? (
                <label className="oml-lb">
                  {t("fieldLink")}
                  <input className="oml-in" type="url" inputMode="url" placeholder="https://" value={fields.ctaUrl} disabled={locked} onChange={(event) => setFields({ ...fields, ctaUrl: event.target.value })} required />
                </label>
              ) : null}
              <ImagePicker
                value={fields.imageUrl}
                profileId={post?.profileId ?? null}
                disabled={locked || pending || !canStore}
                texts={{
                  label: t("image.label"),
                  none: t("image.none"),
                  upload: t("image.upload"),
                  uploading: t("image.uploading"),
                  pick: t("image.pick"),
                  loading: t("image.loading"),
                  remove: t("image.remove"),
                  pickerLabel: t("image.pickerLabel"),
                  noPhotos: t("image.noPhotos"),
                  choose: (n) => t("image.choose", { n }),
                  alt: t("image.alt"),
                  error: (code) => (code === "desconectado" ? tg("connectLede") : code === "caiu" ? tg("dropped") : tg.has(`errors.${code}`) ? tg(`errors.${code}`) : tg("errors.indisponivel")),
                }}
                ai={imageAi ? { price: imageAi.price, label: t("aiImage.open"), promptOf: () => composeImagePrompt(imageAi.parts, imageSubject(fields.titulo, fields.texto)) } : null}
                onChange={(imageUrl) => setFields((current) => ({ ...current, imageUrl }))}
              />
              <div className="oml-row">
                {post && !locked ? (
                  <button type="button" className="oml-btn" disabled={pending} onClick={() => applyCommand({ tipo: "aprovar", id: post.id, agora: new Date().toISOString() })}>
                    {t("approve")}
                  </button>
                ) : null}
                {locked && post ? (
                  <button type="button" className="oml-btn2" disabled={pending} onClick={() => applyCommand({ tipo: "reabrir", id: post.id })}>
                    {t("reopen")}
                  </button>
                ) : (
                  <button type="submit" className={post ? "oml-btn2" : "oml-btn"} disabled={pending}>
                    {post ? t("saveDraft") : t("createDraft")}
                  </button>
                )}
                {post ? (
                  <button
                    type="button"
                    className="oml-btn3 ap-delete"
                    disabled={pending}
                    onClick={() => {
                      const proxima = applyCommand({ tipo: "apagar", id: post.id });
                      if (!proxima) return;
                      setPreferred(null);
                      setFields(fieldsOf(null, defaultDay));
                      window.history.replaceState(null, "", hrefVista("escrever", mes, null));
                    }}
                  >
                    {t("delete")}
                  </button>
                ) : null}
              </div>
            </form>
            {post ? (
              <SchedulePanel
                key={`${post.id}-${schedules[post.id]?.state ?? "none"}`}
                status={statusFor(post)}
                schedule={schedules[post.id] ?? null}
                connected={connected}
                canSchedule={canSchedule && canStore}
                savedZone={savedZone}
                pending={pending}
                isDraft={post.fase === "rascunho"}
                profiles={profiles}
                ownProfile={post.profileId ?? profiles[0]?.id ?? null}
                onSchedule={scheduleNow}
                onCancel={cancelNow}
              />
            ) : null}
          </div>
          <aside className="oml-col ap-preview" aria-label={t("preview")}>
            <p className="oml-k">{t("preview")}</p>
            <article className="oml-card ap-preview-card">
              <span className="oml-s">{[business, texts.tipo[fields.tipo], fields.dia ? shortDay(fields.dia, locale) : null].filter(Boolean).join(" · ")}</span>
              {fields.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="ap-preview-img" src={fields.imageUrl} alt="" referrerPolicy="no-referrer" />
              ) : null}
              <span className="oml-h3">{fields.titulo || t("previewTitle")}</span>
              <p className="oml-p ap-preview-text">{fields.texto || t("previewText")}</p>
              {fields.ctaType !== "nenhum" ? <span className="ap-preview-cta">{texts.cta[fields.ctaType]}</span> : null}
            </article>
          </aside>
        </div>
      )}
    </>
  );
}
