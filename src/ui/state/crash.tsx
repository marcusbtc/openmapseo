"use client";

import { useEffect } from "react";

import { useAnswerTexts } from "./answers";

export function Crash({ error, retry, home }: { error: unknown; retry: () => void; home: string }) {
  const texts = useAnswerTexts();
  useEffect(() => console.error(error), [error]);
  if (!texts) return null;
  return (
    <div className="oml-page">
      <section className="oml-empty" data-align="center" role="alert">
        <h1 className="oml-h1">{texts.crashTitle}</h1>
        <p className="oml-p">{texts.crashBody}</p>
        <div className="oml-row">
          <button type="button" className="oml-btn" onClick={() => retry()}>
            {texts.retry}
          </button>
          <a className="oml-btn2" href={home}>
            {texts.home}
          </a>
        </div>
      </section>
    </div>
  );
}
