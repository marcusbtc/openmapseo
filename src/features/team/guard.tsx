import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageHeader } from "@/ui/app/page-header";
import { currentScope } from "@/features/team/scope";
import { allowedRoute } from "@/features/team/roles";

import "./team.css";

export async function routeGuard(path: string): Promise<ReactNode | null> {
  const e = await currentScope();
  if (e && allowedRoute(e.papel, path)) return null;
  const t = await getTranslations("app.equipe");
  return (
    <div className="oml-page" data-team="no-permission">
      <PageHeader title={t("guardTitle")} lede={t("guardText")}>
        <Link className="oml-btn" href="/app">
          {t("guardBack")}
        </Link>
      </PageHeader>
    </div>
  );
}
