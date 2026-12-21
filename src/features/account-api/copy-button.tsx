"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

const COPIED_FEEDBACK_MS = 1800;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("app.telas.apiPanel");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="oml-btn2 oml-sm cx-api-copy" aria-live="polite" onClick={copy}>
      {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.8} aria-hidden="true" />}
      {copied ? t("copied") : label}
    </button>
  );
}
