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

export type HomeProfile = {
  id: string;
  nome: string;
  cidade: string | null;
  categoria: string | null;
  favorite: boolean;
  nota: number | null;
  avaliacoes: number | null;
  saude: ProfileHealth | null;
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

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}
