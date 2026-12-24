"use client";

import { ArrowUpRight, Copy, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { shareClientAction } from "./actions";

export function ClientShare({ clientId, url }: { clientId: string; url: string | null }) {
  const t = useTranslations("app.clients");
  const [pending, start] = useTransition();

  const share = () =>
    start(async () => {
      const result = await shareClientAction(clientId);
      if (result.ok) toast.success(t("linkCreated"));
      else toast.error(t(`errors.${result.code}`));
    });
  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success(t("copied"));
    } catch {
      toast.error(t("errors.copy"));
    }
  };

  if (!url)
    return (
      <button type="button" className="oml-btn" onClick={share} disabled={pending} aria-busy={pending}>
        <Link2 size={16} strokeWidth={1.75} aria-hidden="true" />
        {t("share")}
      </button>
    );
  return (
    <>
      <a className="oml-btn2" href={url} target="_blank" rel="noopener">
        {t("open")}
        <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </a>
      <button type="button" className="oml-btn2" onClick={() => copy(url)}>
        <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
        {t("copy")}
      </button>
    </>
  );
}
