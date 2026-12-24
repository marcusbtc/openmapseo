"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

const COPIED_FEEDBACK_MS = 1800;

function withoutMarkdown(text: string): string {
  return text.replace(/\*\*|__|`/g, "");
}

export function CopyButton({ text, label, iconOnly = false }: { text: string; label: string; iconOnly?: boolean }) {
  const t = useTranslations("app.nav");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(withoutMarkdown(text));
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      setCopied(false);
    }
  }

  const caption = copied ? t("copied") : label;
  return (
    <button type="button" className={`${iconOnly ? "oml-btn3" : "oml-btn2"} oml-sm cx-copy`} onClick={copy} aria-live="polite" title={iconOnly ? label : undefined}>
      {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.8} aria-hidden="true" />}
      {iconOnly ? <span className="cx-only-reader">{caption}</span> : caption}
    </button>
  );
}
