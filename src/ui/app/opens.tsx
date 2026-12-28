"use client";

import { useTranslations } from "next-intl";
import { createContext, use, type ReactNode } from "react";

import { allowedRoute, type TeamRole } from "@/platform/auth/roles";

const Role = createContext<TeamRole>("dono");

export function RoleProvider({ role, children }: { role: TeamRole; children: ReactNode }) {
  return <Role value={role}>{children}</Role>;
}

export function useCanOpen(): (href: string) => boolean {
  const role = use(Role);
  return (href) => allowedRoute(role, href);
}

export function OpenOnly({ to, children, instead = null }: { to: string; children: ReactNode; instead?: ReactNode }) {
  return useCanOpen()(to) ? children : instead;
}

export function AskManager({ className }: { className?: string }) {
  const t = useTranslations("app.viewOnly");
  return (
    <span className={className} data-ask-manager="">
      {t("askManager")}
    </span>
  );
}
