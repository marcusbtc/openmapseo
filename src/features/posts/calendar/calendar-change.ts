import "server-only";

import { validTimeZone, type PostSchedule, type Command, type PostErrorCode, type PostInput } from "../model";
import type { PostReach } from "../post-scope";
import { changeAccountSchedule } from "../scheduling/schedule";

export type CalendarChangeResult = { ok: true; schedule: PostSchedule } | { ok: false; error: PostErrorCode | "shape" | "ilegivel" | "conta" };

type Raw = Record<string, unknown>;

const text = (value: unknown): value is string => typeof value === "string";

function ctaOf(value: unknown): PostInput["cta"] | null {
  if (typeof value !== "object" || value === null) return null;
  const { tipo, url } = value as Raw;
  if (!text(tipo)) return null;
  return text(url) ? { tipo, url } : { tipo };
}

function created(raw: Raw): Command | null {
  const cta = ctaOf(raw.cta);
  if (!text(raw.id) || !text(raw.postType) || !text(raw.titulo) || !text(raw.texto) || !text(raw.dia) || !cta) return null;
  return {
    tipo: "criar",
    id: raw.id,
    postType: raw.postType,
    titulo: raw.titulo,
    texto: raw.texto,
    dia: raw.dia,
    cta,
    ...(text(raw.imageUrl) ? { imageUrl: raw.imageUrl } : {}),
    ...(text(raw.profileId) ? { profileId: raw.profileId } : {}),
  };
}

function edited(raw: Raw): Command | null {
  if (!text(raw.id)) return null;
  const cta = raw.cta === undefined ? undefined : ctaOf(raw.cta);
  if (cta === null) return null;
  return {
    tipo: "editar",
    id: raw.id,
    ...(text(raw.postType) ? { postType: raw.postType } : {}),
    ...(text(raw.titulo) ? { titulo: raw.titulo } : {}),
    ...(text(raw.texto) ? { texto: raw.texto } : {}),
    ...(text(raw.dia) ? { dia: raw.dia } : {}),
    ...(cta ? { cta } : {}),
    ...(text(raw.imageUrl) || raw.imageUrl === null ? { imageUrl: raw.imageUrl } : {}),
  };
}

export function calendarChangeOf(value: unknown, now: Date): Command | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Raw;
  if (raw.tipo === "criar") return created(raw);
  if (raw.tipo === "editar") return edited(raw);
  if (raw.tipo === "fuso") return validTimeZone(raw.timeZone) ? { tipo: "fuso", timeZone: raw.timeZone } : null;
  if (!text(raw.id)) return null;
  if (raw.tipo === "mover") return text(raw.dia) ? { tipo: "mover", id: raw.id, dia: raw.dia } : null;
  if (raw.tipo === "aprovar") return { tipo: "aprovar", id: raw.id, now: now.toISOString() };
  if (raw.tipo === "reabrir") return { tipo: "reabrir", id: raw.id };
  if (raw.tipo === "apagar") return { tipo: "apagar", id: raw.id };
  return null;
}

export async function changeCalendar(accountId: string, value: unknown, by: PostReach & { now?: Date }): Promise<CalendarChangeResult> {
  const command = calendarChangeOf(value, by.now ?? new Date());
  if (!command) return { ok: false, error: "shape" };
  const changed = await changeAccountSchedule(accountId, command, by);
  return changed.ok ? changed : { ok: false, error: changed.error };
}
