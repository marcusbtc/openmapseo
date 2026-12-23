import { Check, CheckCheck, CirclePause, Clock, TriangleAlert } from "lucide-react";

import type { PostStatus } from "./schedule-rules";

const TONE: Partial<Record<PostStatus, "ok" | "warn" | "bad">> = { published: "ok", failed: "bad", paused: "warn" };

export function StatusChip({ status, label }: { status: PostStatus; label: string }) {
  if (status === "draft" || status === "approved") {
    return (
      <span className="oml-tag" data-status={status}>
        {label}
      </span>
    );
  }
  return (
    <span className="oml-chip" data-tone={TONE[status]} data-status={status}>
      {label}
    </span>
  );
}

export function StatusIcon({ status }: { status: PostStatus }) {
  if (status === "approved") return <Check size={16} strokeWidth={1.5} aria-hidden="true" />;
  if (status === "scheduled") return <Clock size={16} strokeWidth={1.5} aria-hidden="true" />;
  if (status === "published") return <CheckCheck size={16} strokeWidth={1.5} aria-hidden="true" />;
  if (status === "failed") return <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />;
  if (status === "paused") return <CirclePause size={16} strokeWidth={1.5} aria-hidden="true" />;
  return null;
}
