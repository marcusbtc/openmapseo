import { z } from "zod";

import { quote } from "@/features/gbp/prices";

export function healthCredits(): number {
  return quote("saude");
}

export type PlaceId = string & { readonly __brand: "PlaceId" };

export function isPlaceId(value: string): value is PlaceId {
  return value.length > 0 && value === value.trim();
}

const profileSchema = z.object({
  placeId: z.string(),
  name: z.string().trim().min(1),
  claimed: z.boolean().nullable(),
  primaryCategory: z.string().nullable(),
  additionalCategories: z.array(z.string()),
  description: z.string().nullable(),
  phone: z.string().nullable(),
  site: z.string().nullable(),
  daysWithHours: z.number().int().min(0).max(7),
  fullAddress: z.boolean(),
  photoCount: z.number().int().nonnegative(),
  hasCover: z.boolean(),
  googleRating: z.number().min(0).max(5).nullable(),
  reviewCount: z.number().int().nonnegative(),
  attributes: z.array(z.string()),
  services: z.array(z.string()),
});

export const profileShape = profileSchema.shape;

type ParsedProfile = z.infer<typeof profileSchema>;

export type PublicProfile = Omit<ParsedProfile, "placeId"> & { placeId: PlaceId };

export type ProfileResult = { ok: true; profile: PublicProfile } | { ok: false; erro: "perfil_invalido" };

export function parseProfile(input: unknown): ProfileResult {
  const read = profileSchema.safeParse(input);
  if (!read.success) return { ok: false, erro: "perfil_invalido" };
  const { placeId, ...resto } = read.data;
  if (!isPlaceId(placeId)) return { ok: false, erro: "perfil_invalido" };
  return { ok: true, profile: { ...resto, placeId } };
}

export type ItemState = "ok" | "parcial" | "falta";

export type IdItem =
  | "reivindicado"
  | "categoria"
  | "descricao"
  | "telefone"
  | "site"
  | "horario"
  | "endereco"
  | "capa"
  | "fotos"
  | "servicos"
  | "atributos";

export type Detail = { chave: string; valores?: Readonly<Record<string, string | number>> };

export type HealthItem = {
  id: IdItem;
  estado: ItemState;
  weight: number;
  detalhe: Detail;
  pointsLost: number;
};

type Review = { estado: ItemState; detalhe: Detail };

type Rule = {
  id: IdItem;
  weight: number;
  rate: (profile: PublicProfile) => Review | null;
};

export const MIN_DESCRIPTION = 80;
export const MIN_PHOTOS = 10;
export const MIN_SERVICES = 3;
export const MIN_HOURS_DAYS = 5;

function text(value: string | null): string {
  return (value ?? "").trim();
}

function presentItems(list: readonly string[]): string[] {
  return list.map((item) => item.trim()).filter((item) => item.length > 0);
}

const RULES: readonly Rule[] = [
  {
    id: "reivindicado",
    weight: 12,
    rate: (profile): Review | null => {
      if (profile.claimed === null) return null;
      return profile.claimed
        ? { estado: "ok", detalhe: { chave: "reivindicadoOk" } }
        : { estado: "falta", detalhe: { chave: "reivindicadoFalta" } };
    },
  },
  {
    id: "categoria",
    weight: 10,
    rate: (profile): Review | null => {
      const name = text(profile.primaryCategory);
      if (!name) return { estado: "falta", detalhe: { chave: "categoriaFalta" } };
      const extras = presentItems(profile.additionalCategories).filter((c) => c !== name).length;
      return { estado: "ok", detalhe: { chave: "categoriaOk", valores: { name, extras } } };
    },
  },
  {
    id: "descricao",
    weight: 10,
    rate: (profile): Review | null => {
      const n = text(profile.description).length;
      if (n === 0) return { estado: "falta", detalhe: { chave: "descricaoFalta" } };
      if (n < MIN_DESCRIPTION) return { estado: "parcial", detalhe: { chave: "descricaoParcial", valores: { n, min: MIN_DESCRIPTION } } };
      return { estado: "ok", detalhe: { chave: "descricaoOk", valores: { n } } };
    },
  },
  {
    id: "telefone",
    weight: 8,
    rate: (profile) =>
      text(profile.phone) ? { estado: "ok", detalhe: { chave: "telefoneOk" } } : { estado: "falta", detalhe: { chave: "telefoneFalta" } },
  },
  {
    id: "site",
    weight: 8,
    rate: (profile) =>
      text(profile.site) ? { estado: "ok", detalhe: { chave: "siteOk" } } : { estado: "falta", detalhe: { chave: "siteFalta" } },
  },
  {
    id: "horario",
    weight: 10,
    rate: (profile): Review | null => {
      const n = profile.daysWithHours;
      if (n === 0) return { estado: "falta", detalhe: { chave: "horarioFalta" } };
      if (n < MIN_HOURS_DAYS) return { estado: "parcial", detalhe: { chave: "horarioParcial", valores: { n } } };
      return { estado: "ok", detalhe: { chave: "horarioOk", valores: { n } } };
    },
  },
  {
    id: "endereco",
    weight: 8,
    rate: (profile) =>
      profile.fullAddress ? { estado: "ok", detalhe: { chave: "enderecoOk" } } : { estado: "falta", detalhe: { chave: "enderecoFalta" } },
  },
  {
    id: "capa",
    weight: 8,
    rate: (profile) =>
      profile.hasCover ? { estado: "ok", detalhe: { chave: "capaOk" } } : { estado: "falta", detalhe: { chave: "capaFalta" } },
  },
  {
    id: "fotos",
    weight: 10,
    rate: (profile): Review | null => {
      const n = profile.photoCount;
      if (n === 0) return { estado: "falta", detalhe: { chave: "fotosFalta" } };
      if (n < MIN_PHOTOS) return { estado: "parcial", detalhe: { chave: "fotosParcial", valores: { n, min: MIN_PHOTOS } } };
      return { estado: "ok", detalhe: { chave: "fotosOk", valores: { n } } };
    },
  },
  {
    id: "servicos",
    weight: 8,
    rate: (profile): Review | null => {
      const n = presentItems(profile.services).length;
      if (n === 0) return { estado: "falta", detalhe: { chave: "servicosFalta" } };
      if (n < MIN_SERVICES) return { estado: "parcial", detalhe: { chave: "servicosParcial", valores: { n, min: MIN_SERVICES } } };
      return { estado: "ok", detalhe: { chave: "servicosOk", valores: { n } } };
    },
  },
  {
    id: "atributos",
    weight: 8,
    rate: (profile): Review | null => {
      const n = presentItems(profile.attributes).length;
      if (n === 0) return { estado: "falta", detalhe: { chave: "atributosFalta" } };
      return { estado: "ok", detalhe: { chave: "atributosOk", valores: { n } } };
    },
  },
];

function gain(state: ItemState, weight: number): number {
  if (state === "ok") return weight;
  if (state === "parcial") return weight / 2;
  return 0;
}

export function auditProfile(profile: PublicProfile): { nota: number; items: HealthItem[]; semDado: IdItem[] } {
  const items: HealthItem[] = [];
  const withoutData: IdItem[] = [];
  for (const rule of RULES) {
    const result = rule.rate(profile);
    if (!result) {
      withoutData.push(rule.id);
      continue;
    }
    items.push({ id: rule.id, weight: rule.weight, ...result, pointsLost: 0 });
  }
  const weight = items.reduce((soma, item) => soma + item.weight, 0);
  const points = items.reduce((soma, item) => soma + gain(item.estado, item.weight), 0);
  const rating = weight === 0 ? 0 : Math.round((points / weight) * 100);
  const withLoss = items.map((item) => ({
    ...item,
    pointsLost: weight === 0 ? 0 : Math.round(((item.weight - gain(item.estado, item.weight)) / weight) * 100),
  }));
  return { nota: rating, items: withLoss, semDado: withoutData };
}

export type IdManual =
  | "faq-site"
  | "feriado"
  | "fachada"
  | "servicos-loja"
  | "atributos-painel"
  | "categoria-confere"
  | "link-avaliacao";

export const CHECKLIST_MANUAL: readonly IdManual[] = [
  "faq-site",
  "feriado",
  "fachada",
  "servicos-loja",
  "atributos-painel",
  "categoria-confere",
  "link-avaliacao",
];

const IDS_ASK = ["descricao", "servicos", "atributos", "horario"] as const;

export type AskRow =
  | { id: (typeof IDS_ASK)[number]; origem: "nota"; estado: ItemState | "sem_leitura" }
  | { id: "faq-site"; origem: "manual" };

export function askRows(items: readonly HealthItem[]): AskRow[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const rows: AskRow[] = IDS_ASK.map((id) => ({ id, origem: "nota", estado: byId.get(id)?.estado ?? "sem_leitura" }));
  rows.push({ id: "faq-site", origem: "manual" });
  return rows;
}

export type ProgressPoint = { em: string; nota: number };

export function dailyProgress(readings: readonly { em: string; nota: number }[]): ProgressPoint[] {
  const perDay = new Map<string, { em: string; nota: number }>();
  for (const reading of [...readings].sort((a, b) => a.em.localeCompare(b.em))) perDay.set(reading.em.slice(0, 10), reading);
  return [...perDay].map(([day, reading]) => ({ em: day, nota: reading.nota }));
}

export type Origin = "leitura" | "exemplo";

export type HealthScreen = {
  nome: string;
  profile: PublicProfile;
  nota: number;
  creditos: number;
  notaGoogle: number | null;
  totalAvaliacoes: number;
  items: HealthItem[];
  evolucao: ProgressPoint[];
  manual: readonly IdManual[];
  faltas: number;
  parciais: number;
  unknown: IdItem[];
  biggestGains: { id: IdItem; pontos: number }[];
  origem: Origin;
  ask: AskRow[];
};

const STATE_ORDER: Record<ItemState, number> = { falta: 0, parcial: 1, ok: 2 };

export function sortItems(items: readonly HealthItem[]): HealthItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.pointsLost - a.item.pointsLost || STATE_ORDER[a.item.estado] - STATE_ORDER[b.item.estado] || a.index - b.index)
    .map(({ item }) => item);
}

export function buildScreen(profile: PublicProfile, progress: readonly ProgressPoint[], origin: Origin): HealthScreen {
  const audit = auditProfile(profile);
  const items = sortItems(audit.items);
  return {
    nome: profile.name,
    profile,
    nota: audit.nota,
    creditos: healthCredits(),
    notaGoogle: profile.googleRating,
    totalAvaliacoes: profile.reviewCount,
    items,
    evolucao: [...progress],
    manual: CHECKLIST_MANUAL,
    faltas: items.filter((item) => item.estado === "falta").length,
    parciais: items.filter((item) => item.estado === "parcial").length,
    unknown: audit.semDado,
    biggestGains: items.filter((item) => item.pointsLost > 0).slice(0, 3).map((item) => ({ id: item.id, pontos: item.pointsLost })),
    origem: origin,
    ask: askRows(audit.items),
  };
}

export const SAMPLE_HISTORY: readonly ProgressPoint[] = [
  { em: "2026-08-30", nota: 48 },
  { em: "2026-09-28", nota: 55 },
  { em: "2026-10-26", nota: 61 },
  { em: "2026-11-16", nota: 68 },
  { em: "2026-11-29", nota: 74 },
];

export const rawSampleProfile = {
  placeId: "ChIJexemploPetIguacu",
  name: "Pet Shop Iguaçu",
  claimed: true,
  primaryCategory: "Pet shop",
  additionalCategories: ["Banho e tosa"],
  description: "Banho e tosa.",
  phone: "+55 45 99999-0000",
  site: "https://petshopiguacu.example",
  daysWithHours: 7,
  fullAddress: true,
  photoCount: 4,
  hasCover: true,
  googleRating: 4.6,
  reviewCount: 128,
  attributes: [] as string[],
  services: [] as string[],
};
