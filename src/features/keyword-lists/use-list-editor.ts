"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withBusiness } from "@/features/businesses/address";

import { clusterKeywordListAction, deleteKeywordListAction, keywordListVolumeAction, updateKeywordListAction, type ListAnswer } from "./actions";
import { fill, type ListEditorSetup, type PaidAction } from "./list-editor-setup";

export type ListEditorState = ReturnType<typeof useListEditor>;

export type WordsView = "free" | "ai" | "all";

type Done = Extract<ListAnswer, { ok: true }>;

const newKey = () => `k${crypto.randomUUID().replace(/-/g, "")}`;

const paidText = (action: PaidAction, answer: Done) => (answer.charged ? action.done.charged : action.done.free);

export function useListEditor({ list, businessId, aiGroups, volume, t }: ListEditorSetup) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(list.name);
  const [profileId, setProfileId] = useState(list.profileId ?? "");
  const [paste, setPaste] = useState("");
  const [panel, setPanel] = useState<"add" | "options" | null>(null);
  const [wantedView, setView] = useState<WordsView>(list.aiClusters ? "ai" : "free");
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const view = wantedView === "ai" && !list.aiClusters ? "free" : wantedView;
  const keywords = list.items.map((i) => i.keyword);
  const errorText = (code: string) => t.errors[code] ?? t.errors.failed!;
  const addedText = (a: Done) => fill(a.skipped ? t.added! : t.addedAll!, { added: a.added, skipped: a.skipped });

  function run(task: () => Promise<ListAnswer>, done: (answer: Done) => string) {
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

  const removeOne = (keyword: string) => run(() => updateKeywordListAction(list.id, { remove: [keyword] }), () => fill(t.removed!, { keyword }));

  const toggleOne = (keyword: string) =>
    keywords.some((k) => k.toLocaleLowerCase() === keyword.toLocaleLowerCase())
      ? removeOne(keyword)
      : run(() => updateKeywordListAction(list.id, { items: [{ keyword, volume: null, cpc: null }] }), addedText);

  const addPasted = () =>
    run(
      () => updateKeywordListAction(list.id, { paste }),
      (answer) => {
        setPaste("");
        return addedText(answer);
      },
    );

  const saveDetails = () => run(() => updateKeywordListAction(list.id, { name, profileId: profileId || null }), () => t.saved!);

  const readVolume = () => volume && run(() => keywordListVolumeAction(list.id, businessId, newKey()), (answer) => paidText(volume, answer));

  const groupWithAi = () =>
    aiGroups &&
    run(
      () => clusterKeywordListAction(list.id, businessId, newKey()),
      (answer) => {
        setView("ai");
        return paidText(aiGroups, answer);
      },
    );

  function deleteList() {
    if (!window.confirm(fill(t.deleteConfirm!, { name: list.name }))) return;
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

  const togglePanel = (wanted: "add" | "options") => setPanel((open) => (open === wanted ? null : wanted));

  return { pending, name, setName, profileId, setProfileId, paste, setPaste, panel, togglePanel, view, setView, status, keywords, removeOne, toggleOne, addPasted, saveDetails, readVolume, groupWithAi, deleteList };
}
