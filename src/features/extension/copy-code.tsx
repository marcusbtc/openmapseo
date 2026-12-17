"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyCode({ target, label, copied, failed }: { target: string; label: string; copied: string; failed: string }) {
  const [state, setState] = useState<"idle" | "ok" | "error">("idle");
  async function copy() {
    const el = document.getElementById(target) as HTMLTextAreaElement | null;
    if (!el) return;
    try {
      await navigator.clipboard.writeText(el.value);
      setState("ok");
      setTimeout(() => setState("idle"), 1800);
    } catch {
      el.select();
      setState("error");
    }
  }
  return (
    <div className="oml-row">
      <button type="button" className="oml-btn" onClick={copy}>
        {state === "ok" ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.8} aria-hidden="true" />}
        {state === "ok" ? copied : label}
      </button>
      <span className="oml-s oml-bad" role="status" aria-live="polite">
        {state === "error" ? failed : ""}
      </span>
    </div>
  );
}
