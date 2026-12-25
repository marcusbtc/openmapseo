import "server-only";

import { prisma } from "@/platform/db/prisma";
import { writeCache, readCache } from "@/platform/google-connection/cache";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure } from "@/platform/google-connection/types";

import { searchConsoleClient, SearchConsoleError, chooseProperty, readSearchConsole, type ScErrorCode, type ScData } from "./search-console-api";

const NETWORK = "GOOGLE_BUSINESS" as const;
const CACHE_MS = 6 * 3600_000;

export type SearchConsoleState =
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "sem_escopo"; oauth: boolean; local: string }
  | { tipo: "sem_site"; local: string }
  | { tipo: "sem_propriedade"; local: string; site: string; properties: string[] }
  | { tipo: "conectado"; local: string; dados: ScData }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: ScErrorCode };

const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof SearchConsoleError && e.code === "token");

type Reading = { tipo: "sem_propriedade"; properties: string[] } | { tipo: "ok"; dados: ScData };

export async function searchConsoleState(accountId: string, site: string | null): Promise<SearchConsoleState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { tipo: "desconectado", oauth };
  if (!l.validatedAt) return { tipo: "caiu", oauth, local: l.displayName };
  if (!site) return { tipo: "sem_site", local: l.displayName };

  const key = `${accountId}:${NETWORK}:search-console:${site.toLowerCase()}`;
  let reading = readCache<Reading>(key);
  try {
    if (!reading) {
      reading = await withConnection(
        accountId,
        NETWORK,
        async (con): Promise<Reading> => {
          const c = searchConsoleClient({ token: con.token });
          const props = await c.properties();
          const p = chooseProperty(props, site);
          if (!p) return { tipo: "sem_propriedade", properties: props.map((x) => x.url).slice(0, 20) };
          return { tipo: "ok", dados: await readSearchConsole(c, p.url) };
        },
        dropped,
      );
      writeCache(key, reading, reading.tipo === "ok" ? CACHE_MS : 10 * 60_000);
    }
  } catch (e) {
    if (dropped(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { tipo: "caiu", oauth, local: l.displayName };
    if (e instanceof SearchConsoleError && (e.code === "escopo" || e.code === "permissao")) return { tipo: "sem_escopo", oauth, local: l.displayName };
    return { tipo: "erro", oauth, local: l.displayName, codigo: e instanceof SearchConsoleError ? e.code : "indisponivel" };
  }
  if (reading.tipo === "sem_propriedade") return { tipo: "sem_propriedade", local: l.displayName, site, properties: reading.properties };
  return { tipo: "conectado", local: l.displayName, dados: reading.dados };
}

export async function pagesWithImpressions(accountId: string, site: string | null): Promise<number | null> {
  const e = await searchConsoleState(accountId, site).catch(() => null);
  return e?.tipo === "conectado" ? e.dados.pagesWithImpressions : null;
}
