"use client";

import { useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { say } from "./signals";
import { answered } from "./use-work";

type FormAction = (form: FormData) => unknown;

async function arrives(action: FormAction, form: FormData): Promise<boolean> {
  return answered(
    async () => {
      await action(form);
      return true;
    },
    () => false,
  );
}

export function ActionForm({ action, keepTyped = false, said, ...props }: Omit<ComponentProps<"form">, "action" | "onReset"> & { action: FormAction; keepTyped?: boolean; said?: string }) {
  const lost = useRef(false);
  return (
    <form
      {...props}
      action={async (form) => {
        lost.current = !(await arrives(action, form));
        if (said && !lost.current) say(said);
      }}
      onReset={(event) => {
        if (keepTyped || lost.current) event.preventDefault();
      }}
    />
  );
}

export function PendingButton({ pendingLabel, formAction, disabled = false, children, ...props }: Omit<ComponentProps<"button">, "formAction" | "type"> & { pendingLabel?: ReactNode; formAction?: FormAction }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      {...props}
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      formAction={
        formAction
          ? async (form) => {
              await arrives(formAction, form);
            }
          : undefined
      }
    >
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
