"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { loadProfileFieldsAction, previewProfileFieldsAction, saveProfileFieldsAction, type DiffLine, type LoadedFields } from "./actions";
import type { EditableField } from "./model";
import { inputOf, type Form } from "./profile-form";
import { useWork } from "@/ui/state/use-work";

type Start = { form: Form; term?: string; note?: string };

type Idle = { kind: "idle"; notice?: string; tone?: "ok" | "warn" };
type Editing = { kind: "editing"; loaded: LoadedFields; error?: string } & Start;
type Review = { kind: "review"; loaded: LoadedFields; diffs: DiffLine[]; reverification: boolean; error?: string } & Start;

export type Phase = Idle | Editing | Review;

export type ProfileEdit = ReturnType<typeof useProfileEdit>;

export function useProfileEdit(profileId: string) {
  const t = useTranslations("app.profileEdit");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [pending, begin] = useWork();
  const errorOf = (code: string, detail?: string | null) => (code === "recusado" && detail ? t("errors.refusedBy", { detail }) : t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));
  const fieldName = (f: EditableField) => t(`field.${f}`);

  const open = (prepare?: (loaded: LoadedFields, form: Form) => Promise<Start>) =>
    begin(async () => {
      const loaded = await loadProfileFieldsAction(profileId).catch(() => ({ ok: false as const, code: "indisponivel" }));
      if (!loaded.ok) return setPhase({ kind: "idle", notice: errorOf(loaded.code), tone: "warn" });
      const form: Form = { title: loaded.title, phone: loaded.phone, website: loaded.website, primary: loaded.primary, additional: loaded.additional };
      setPhase({ kind: "editing", loaded, ...(prepare ? await prepare(loaded, form) : { form }) });
    });

  const review = (p: Editing) =>
    begin(async () => {
      const r = await previewProfileFieldsAction(profileId, inputOf(p.form, p.loaded)).catch(() => ({ ok: false as const, code: "indisponivel", detail: null }));
      if (!r.ok) return setPhase({ ...p, error: errorOf(r.code, r.detail) });
      setPhase({ kind: "review", loaded: p.loaded, form: p.form, diffs: r.diffs, reverification: r.reverification });
    });

  const send = (p: Review) =>
    begin(async () => {
      const r = await saveProfileFieldsAction(profileId, inputOf(p.form, p.loaded)).catch(() => ({ ok: false as const, code: "indisponivel", detail: null, written: [] as EditableField[] }));
      if (!r.ok) {
        const saved = r.written?.length ? ` ${t("partial", { fields: r.written.map(fieldName).join(", ") })}` : "";
        if (r.written?.length) router.refresh();
        return setPhase({ ...p, error: `${errorOf(r.code, r.detail)}${saved}` });
      }
      setPhase({ kind: "idle", notice: [t("saved", { n: r.written.length }), r.protectionUpdated ? t("savedProtected") : ""].filter(Boolean).join(" "), tone: "ok" });
      router.refresh();
    });

  return {
    phase,
    pending,
    open,
    review,
    send,
    change: (p: Editing, form: Form) => setPhase({ ...p, form, error: undefined }),
    back: (p: Review) => setPhase({ kind: "editing", loaded: p.loaded, form: p.form }),
    close: () => {
      if (!pending) setPhase({ kind: "idle" });
    },
  };
}
