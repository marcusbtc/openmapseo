"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { withBusiness } from "@/ui/app/business-address";
import { useWork } from "@/ui/state/use-work";

import { clusterKeywordListAction, deleteKeywordListAction, keywordListVolumeAction, updateKeywordListAction, type ListAnswer } from "./actions";

export type ListEditorState = ReturnType<typeof useListEditor>;

type ListPanel = "add" | "new" | "options";

type Done = Extract<ListAnswer, { ok: true }>;

const newKey = () => `k${crypto.randomUUID().replace(/-/g, "")}`;

export function useListErrors() {
  const t = useTranslations("app.keywordLists.errors");
  return (code: string) => (t.has(code as "failed") ? t(code as "failed") : t("failed"));
}

export function useListEditor(list: { id: string; name: string }, businessId: string | null) {
  const t = useTranslations("app.keywordLists");
  const errorText = useListErrors();
  const router = useRouter();
  const [pending, start] = useWork();
  const [panel, setPanel] = useState<ListPanel | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  function run(task: () => Promise<ListAnswer>, done: (answer: Done) => string | null) {
    setStatus(null);
    start(async () => {
      const answer = await task().catch((): ListAnswer => ({ ok: false, code: "failed" }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: errorText(answer.code) });
        return;
      }
      const text = done(answer);
      if (text) setStatus({ tone: "ok", text });
      router.refresh();
    });
  }

  const remove = (keyword: string) => run(() => updateKeywordListAction(list.id, { remove: [keyword] }), () => t("removed", { keyword }));

  const add = (paste: string) =>
    run(
      () => updateKeywordListAction(list.id, { paste }),
      ({ added, skipped }) => {
        setPanel(null);
        return skipped ? t("added", { added, skipped }) : t("addedAll", { added });
      },
    );

  const save = (name: string, profileId: string | null) => run(() => updateKeywordListAction(list.id, { name, profileId }), () => t("saved"));

  const readVolume = () => run(() => keywordListVolumeAction(list.id, businessId, newKey()), ({ charged }) => t("volumeAdded", { credits: charged ?? 0 }));

  const groupWithAi = () => run(() => clusterKeywordListAction(list.id, businessId, newKey()), ({ charged }) => t("groupedAi", { credits: charged ?? 0 }));

  function deleteList() {
    if (!window.confirm(t("deleteConfirm", { name: list.name }))) return;
    run(
      () => deleteKeywordListAction(list.id),
      () => {
        router.push(withBusiness("/app/keyword-lists", businessId));
        return null;
      },
    );
  }

  const togglePanel = (wanted: ListPanel) => setPanel((open) => (open === wanted ? null : wanted));

  return { pending, panel, setPanel, togglePanel, status, remove, add, save, readVolume, groupWithAi, deleteList };
}
