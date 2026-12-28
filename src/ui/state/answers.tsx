"use client";

import { createContext, use, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";

import type { AnswerTexts } from "./answer-texts";
import { isOpening, onLostAnswer, onOpening, onSaid } from "./signals";

const LOST_TOAST = "lost-answer";
const Texts = createContext<AnswerTexts | null>(null);

export function useAnswerTexts(): AnswerTexts | null {
  return use(Texts);
}

export function Answers({ texts, children }: { texts: AnswerTexts; children: ReactNode }) {
  const opening = useSyncExternalStore(onOpening, isOpening, () => false);
  useEffect(() => onLostAnswer(() => toast.error(texts.lost, { id: LOST_TOAST })), [texts.lost]);
  useEffect(() => onSaid((text) => toast.success(text)), []);
  return (
    <Texts value={texts}>
      {children}
      <div className="answers-opening" role="status" data-on={opening ? "" : undefined}>
        {opening ? <span className="answers-opening-text">{texts.opening}</span> : null}
      </div>
    </Texts>
  );
}
