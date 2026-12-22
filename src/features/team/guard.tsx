import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";
import { currentScope, primaryInScope } from "@/features/team/scope";
import { allowedRoute, can } from "@/features/team/roles";

import { SwitchClient } from "./switch-client";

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

export async function clientGuard(): Promise<ReactNode | null> {
  if (await primaryInScope()) return null;
  const e = await currentScope();
  const t = await getTranslations("app.equipe");
  const profiles = e?.perfis?.length
    ? await db.googleProfile.findMany({ where: { accountId: e.accountId, id: { in: e.perfis } }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true } })
    : [];
  const canSwitch = e !== null && can(e.papel, "escrever");
  return (
    <div className="oml-page" data-team="client-out-of-scope">
      <PageHeader title={t("outTitle")} lede={!profiles.length ? t("outNone") : canSwitch ? t("outText") : t("outReadOnly")} />
      {profiles.length ? (
        <section className="oml-card">
          <ul className="eq-list">
            {profiles.map((p) => (
              <li key={p.id} className="oml-li eq-line">
                <span className="oml-col">
                  <span className="eq-strong">{p.name}</span>
                  {p.city ? <span className="oml-s">{p.city}</span> : null}
                </span>
                {canSwitch ? <SwitchClient perfilId={p.id}>{t("workOn")}</SwitchClient> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
