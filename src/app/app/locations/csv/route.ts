import { getLocale, getTranslations } from "next-intl/server";

import { locationsCsv, locationsCsvHeader, filterLocations, readFilter, sortLocations } from "@/features/agency/locations";
import { readLocations } from "@/features/agency/locations-store";
import { currentScope } from "@/features/team/scope";
import { can } from "@/features/team/roles";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const e = await currentScope();
  if (!e) return new Response("Unauthorized", { status: 401 });
  const [t, locale] = await Promise.all([getTranslations("app.locais"), getLocale()]);
  const f = readFilter(Object.fromEntries(new URL(req.url).searchParams));
  const rows = sortLocations(filterLocations(await readLocations(e.accountId, can(e.papel, "verTodos")), f), f.ordem, locale);
  const body = locationsCsv(rows, locationsCsvHeader(t), (state) => t(`state.${state}`));
  const day = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${body}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="locais-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
