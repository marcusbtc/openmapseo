import type { RankBand } from "@/features/grid/model";
import type { IdItem, HealthItem } from "@/features/health/health";

export type HealthGroup = "info" | "fotos" | "horario" | "servicos";

const HEALTH_GROUPS: Record<HealthGroup, readonly IdItem[]> = {
  info: ["reivindicado", "categoria", "descricao", "telefone", "site", "endereco"],
  fotos: ["capa", "fotos"],
  horario: ["horario"],
  servicos: ["servicos", "atributos"],
};

export type ProfileHealth = {
  nota: number;
  prontos: number;
  total: number;
  lidaEm: Date;
  items: HealthItem[];
  groups: Array<{ grupo: HealthGroup; nota: number }>;
};

export type ProfileState = "sem_leitura" | "ruim" | "atencao" | "ok";

export type GridCell = { row: number; column: number; band: RankBand };

export type ProfileGrid = {
  avgRank: number;
  top3Percent: number;
  size: number;
  keyword: string;
  cells: GridCell[];
};

export type HomeProfile = {
  id: string;
  nome: string;
  cidade: string | null;
  categoria: string | null;
  favorite: boolean;
  nota: number | null;
  avaliacoes: number | null;
  saude: ProfileHealth | null;
  grade: ProfileGrid | null;
  estado: ProfileState;
};

const gain = (item: HealthItem) => (item.estado === "ok" ? item.weight : item.estado === "parcial" ? item.weight / 2 : 0);

export function ratingsByGroup(items: readonly HealthItem[]): Array<{ grupo: HealthGroup; nota: number }> {
  return (Object.keys(HEALTH_GROUPS) as HealthGroup[]).flatMap((group) => {
    const ofGroup = items.filter((i) => HEALTH_GROUPS[group].includes(i.id));
    const weight = ofGroup.reduce((s, i) => s + i.weight, 0);
    if (!weight) return [];
    return [{ grupo: group, nota: Math.round((ofGroup.reduce((s, i) => s + gain(i), 0) / weight) * 100) }];
  });
}

export function profileState(health: ProfileHealth | null): ProfileState {
  if (!health) return "sem_leitura";
  if (health.nota < 50) return "ruim";
  if (health.nota < 80) return "atencao";
  return "ok";
}

export type Order = "precisa" | "saude" | "nome";

export function readOrder(v: string | string[] | undefined): Order {
  return v === "saude" || v === "nome" ? v : "precisa";
}

const STATE_WEIGHT: Record<ProfileState, number> = { ruim: 0, sem_leitura: 1, atencao: 2, ok: 3 };

export function sortProfiles(profiles: readonly HomeProfile[], order: Order, locale: string): HomeProfile[] {
  const list = [...profiles];
  if (order === "nome") return list.sort((a, b) => a.nome.localeCompare(b.nome, locale));
  if (order === "saude") return list.sort((a, b) => (b.saude?.nota ?? -1) - (a.saude?.nota ?? -1));
  return list.sort((a, b) => STATE_WEIGHT[a.estado] - STATE_WEIGHT[b.estado] || (a.saude?.nota ?? 0) - (b.saude?.nota ?? 0));
}

export function googleRating(profiles: readonly HomeProfile[]): { nota: number | null; avaliacoes: number } {
  const com = profiles.filter((p) => p.nota !== null);
  const reviews = profiles.reduce((s, p) => s + (p.avaliacoes ?? 0), 0);
  if (!com.length) return { nota: null, avaliacoes: reviews };
  const pesos = com.map((p) => Math.max(1, p.avaliacoes ?? 0));
  const soma = com.reduce((s, p, i) => s + (p.nota ?? 0) * pesos[i], 0);
  return { nota: Math.round((soma / pesos.reduce((a, b) => a + b, 0)) * 10) / 10, avaliacoes: reviews };
}

export type AggregatedHealth = {
  nota: number;
  prontos: number;
  total: number;
  groups: Array<{ grupo: HealthGroup; nota: number }>;
  worstItems: IdItem[];
  lidos: number;
  latestReading: Date | null;
};

export function aggregateHealth(profiles: readonly HomeProfile[]): AggregatedHealth | null {
  const readItems = profiles.flatMap((p) => (p.saude ? [p.saude] : []));
  if (!readItems.length) return null;
  const media = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  const groups = (Object.keys(HEALTH_GROUPS) as HealthGroup[]).flatMap((group) => {
    const ratings = readItems.flatMap((s) => s.groups.filter((g) => g.grupo === group).map((g) => g.nota));
    return ratings.length ? [{ grupo: group, nota: media(ratings) }] : [];
  });
  const lostPoints = new Map<IdItem, number>();
  for (const i of readItems.flatMap((s) => s.items)) if (i.pointsLost > 0) lostPoints.set(i.id, (lostPoints.get(i.id) ?? 0) + i.pointsLost);
  return {
    nota: media(readItems.map((s) => s.nota)),
    prontos: readItems.reduce((s, l) => s + l.prontos, 0),
    total: readItems.reduce((s, l) => s + l.total, 0),
    groups,
    worstItems: [...lostPoints].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => id),
    lidos: readItems.length,
    latestReading: readItems.reduce<Date | null>((m, s) => (!m || s.lidaEm > m ? s.lidaEm : m), null),
  };
}

type Priority = "alta" | "hoje" | "semana";

export const PRIORITY_ATTR: Record<Priority, string> = { alta: "high", hoje: "today", semana: "week" };

export type Wait =
  | { tipo: "conectar"; priority: Priority; href: string }
  | { tipo: "ler"; priority: Priority; href: string; profileId: string; perfil: string }
  | { tipo: "item"; priority: Priority; href: string; profileId: string; perfil: string; item: IdItem; pontos: number; falta: boolean }
  | { tipo: "creditos"; priority: Priority; href: string };

const PRIORITY_WEIGHT: Record<Priority, number> = { alta: 0, hoje: 1, semana: 2 };

export function buildWaits(input: {
  perfis: readonly HomeProfile[];
  comGoogle: boolean;
  saldo: number;
  billing: boolean;
}): Wait[] {
  const list: Wait[] = [];
  for (const p of input.perfis) {
    if (!p.saude) {
      list.push({ tipo: "ler", priority: "hoje", href: "/app/health", profileId: p.id, perfil: p.nome });
      continue;
    }
    const openItems = p.saude.items
      .filter((i) => i.pointsLost > 0)
      .sort((a, b) => b.pointsLost - a.pointsLost)
      .slice(0, 2);
    for (const i of openItems)
      list.push({
        tipo: "item",
        priority: i.pointsLost >= 10 ? "alta" : "semana",
        href: "/app/health",
        profileId: p.id,
        perfil: p.nome,
        item: i.id,
        pontos: i.pointsLost,
        falta: i.estado === "falta",
      });
  }
  if (input.billing && input.saldo <= 0) list.push({ tipo: "creditos", priority: "hoje", href: "/app/purchase" });
  if (!input.comGoogle) list.push({ tipo: "conectar", priority: "semana", href: "/app/connections" });
  return list
    .map((e, i) => ({ e, i }))
    .sort((a, b) => PRIORITY_WEIGHT[a.e.priority] - PRIORITY_WEIGHT[b.e.priority] || a.i - b.i)
    .map(({ e }) => e);
}

export function profilesWaiting(waits: readonly Wait[]): number {
  return new Set(waits.flatMap((w) => ("profileId" in w ? [w.profileId] : []))).size;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}
