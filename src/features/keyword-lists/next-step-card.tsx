"use client";

import Link from "@/ui/app/link";

import type { ListEditorSetup, ShownStep } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function NextStepCard({ step, setup, editor }: { step: ShownStep; setup: ListEditorSetup; editor: ListEditorState }) {
  const { t, volume } = setup;
  return (
    <section className="oml-tile oml-action-bar" aria-labelledby="kl-step" data-keyword-list-step="">
      <div className="oml-col kl-step-text">
        <p className="oml-k">{t.stepLabel}</p>
        <h3 id="kl-step" className="oml-h2">
          {step.title}
        </h3>
        <p className="oml-p">{step.text}</p>
      </div>
      {step.action === "volume" ? (
        <button type="button" className="oml-btn" disabled={editor.pending} onClick={editor.readVolume} data-keyword-list-volume="">
          {editor.pending ? t.reading : volume?.label}
        </button>
      ) : (
        <Link className="oml-btn" href={step.action.href}>
          {step.action.label}
        </Link>
      )}
    </section>
  );
}
