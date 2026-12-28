"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { withBusiness } from "@/ui/app/business-address";
import { useWork } from "@/ui/state/use-work";

import { createKeywordListAction, type ListAnswer } from "./actions";
import { AddWords } from "./add-words";
import type { BoardSetup } from "./list-setup";
import { useListErrors } from "./use-list-editor";
import { OpenMap } from "./word-map";

export function NewList({ setup, onCancel }: { setup: BoardSetup; onCancel?: () => void }) {
  const t = useTranslations("app.keywordLists");
  const errorText = useListErrors();
  const router = useRouter();
  const [pending, start] = useWork();
  const [problem, setProblem] = useState<string | null>(null);
  const { businessId, lists, place } = setup;

  function create(paste: string, name: string) {
    setProblem(null);
    start(async () => {
      const answer = await createKeywordListAction({ name, profileId: businessId, paste }).catch((): ListAnswer => ({ ok: false, code: "failed" }));
      if (!answer.ok) {
        setProblem(errorText(answer.code));
        return;
      }
      router.push(withBusiness(`/app/keyword-lists?list=${encodeURIComponent(answer.id)}`, businessId));
      router.refresh();
    });
  }

  return (
    <div className="kl-board" data-keyword-list-create="">
      <AddWords setup={setup} kind={lists.length ? "new" : "first"} known={[]} pending={pending} problem={problem} onSave={create} onCancel={onCancel} />
      <OpenMap place={place} title={t("mapHintTitle")} text={t("mapHint")} />
    </div>
  );
}
