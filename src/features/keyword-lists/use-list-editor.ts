"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withBusiness } from "@/features/businesses/address";

import { deleteKeywordListAction, updateKeywordListAction, type ListAnswer } from "./actions";
import { fill, type ListEditorSetup } from "./list-editor-setup";

export type ListEditorState = ReturnType<typeof useListEditor>;

export function useListEditor({ list, businessId, freeClusters, t }: ListEditorSetup) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(list.name);
  const [profileId, setProfileId] = useState(list.profileId ?? "");
  const [paste, setPaste] = useState("");
  const [view, setView] = useState<"free" | "ai">(list.aiClusters ? "ai" : "free");
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const clusters = view === "ai" && list.aiClusters ? list.aiClusters.clusters : freeClusters;
  const keywords = list.items.map((i) => i.keyword);
  const errorText = (code: string) => t.errors[code] ?? t.errors.failed!;

  function run(task: () => Promise<ListAnswer>, done: (answer: Extract<ListAnswer, { ok: true }>) => string) {
    setStatus(null);
    start(async () => {
      const answer = await task().catch((): ListAnswer => ({ ok: false, code: "failed" }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: errorText(answer.code) });
        return;
      }
      setStatus({ tone: "ok", text: done(answer) });
      router.refresh();
    });
  }

  const addOne = (keyword: string) =>
    keywords.some((k) => k.toLocaleLowerCase() === keyword.toLocaleLowerCase())
      ? run(() => updateKeywordListAction(list.id, { remove: [keyword] }), () => fill(t.removed, { keyword }))
      : run(() => updateKeywordListAction(list.id, { items: [{ keyword, volume: null, cpc: null }] }), (a) => fill(t.added, { added: a.added, skipped: a.skipped }));

  function deleteList() {
    if (!window.confirm(fill(t.deleteConfirm, { name: list.name }))) return;
    start(async () => {
      const answer = await deleteKeywordListAction(list.id).catch((): ListAnswer => ({ ok: false, code: "failed" }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: errorText(answer.code) });
        return;
      }
      router.push(withBusiness("/app/keyword-lists", businessId));
      router.refresh();
    });
  }

  return {
    pending,
    name,
    setName,
    profileId,
    setProfileId,
    paste,
    setPaste,
    view,
    setView,
    status,
    clusters,
    keywords,
    run,
    addOne,
    deleteList,
  };
}
