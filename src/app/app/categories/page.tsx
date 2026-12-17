import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { EngineScreen } from "@/features/engines/engine-screen";
import { screenTitle } from "@/demo/health";
import { readTarget, cameFromLink } from "@/features/extension/target";

import "@/features/categories/categories.css";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("categories")) } };
}

function modeLink(sp: Record<string, string | string[] | undefined>, mode: "keyword" | "profile"): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && k !== "mode") p.set(k, v);
  p.set("mode", mode);
  return `?${p}`;
}

export default async function Categories({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, t, tc] = await Promise.all([searchParams, getTranslations("app.alvo"), getTranslations("app.categoriasTela")]);
  const target = readTarget(sp);
  const profile = target ? target.mode === "profile" || (target.mode !== "keyword" && Boolean(target.cid || target.placeId)) : sp.mode === "profile";
  return (
    <div className="oml-page cx-category">
      <PageHeader title={tc("title")} lede={tc("lede")}>
        <nav className="oml-seg" aria-label={tc("modes")}>
          <a href={modeLink(sp, "keyword")} aria-current={profile ? undefined : "page"}>
            {tc("byKeyword")}
          </a>
          <a href={modeLink(sp, "profile")} aria-current={profile ? "page" : undefined}>
            {tc("byProfile")}
          </a>
        </nav>
      </PageHeader>
      <div className="cx-category-body">
        <EngineScreen
          motor={profile ? "categorias-perfil" : "categorias-palavra"}
          alvo={target}
          doLink={cameFromLink(sp)}
        />
      </div>
    </div>
  );
}
