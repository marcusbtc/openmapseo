"use client";

import { useTranslations } from "next-intl";
import { createContext, use, type ReactNode } from "react";

const CanWrite = createContext(true);

export function WriterProvider({ canWrite, children }: { canWrite: boolean; children: ReactNode }) {
  return <CanWrite value={canWrite}>{children}</CanWrite>;
}

export function useCanWrite(): boolean {
  return use(CanWrite);
}

export function WriterOnly({ children, instead = null }: { children: ReactNode; instead?: ReactNode }) {
  return useCanWrite() ? children : instead;
}

export function ViewOnlyNote() {
  const t = useTranslations("app.viewOnly");
  return (
    <p className="oml-notice" role="note" data-view-only="">
      {t("note")}
    </p>
  );
}
