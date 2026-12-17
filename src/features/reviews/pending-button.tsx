"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function ButtonBody({ pending, pendingLabel, children }: { pending: boolean; pendingLabel?: string; children: ReactNode }) {
  return <>{pending && pendingLabel ? pendingLabel : children}</>;
}

export function PendingButton({ className, children, formAction, disabled = false, pendingLabel }: { className: string; children: ReactNode; formAction?: (form: FormData) => void | Promise<void>; disabled?: boolean; pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} formAction={formAction} aria-busy={pending || undefined}>
      <ButtonBody pending={pending} pendingLabel={pendingLabel}>
        {children}
      </ButtonBody>
    </button>
  );
}
