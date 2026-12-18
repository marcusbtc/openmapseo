"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { revokeProposalLinkAction } from "./actions";

export function RevokeProposalLink({ id, label, busy }: { id: string; label: string; busy: string }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  return (
    <button
      type="button"
      className="oml-btn3 oml-sm"
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        begin(async () => {
          await revokeProposalLinkAction(id);
          router.refresh();
        })
      }
      data-proposal-revoke=""
    >
      {pending ? busy : label}
    </button>
  );
}
