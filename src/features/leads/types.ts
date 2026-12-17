import type { WithSource } from "@/features/billing/credits/source";

export type LeadBusiness = {
  id: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  site: string;
  rating: number | null;
  reviewCount: number;
  claimed: boolean | null;
  placeId: string | null;
  mapsLink: string;
};

export type LeadsQuery = {
  term: string;
  city: string;
  country: string;
  limite: number;
};

export type QueryError = "termo_vazio" | "cidade_vazia" | "pais_invalido" | "limite_invalido";

export type Finding = WithSource & { items: LeadBusiness[]; found: number; truncated: boolean };

export const LIMIT_MAX = 200;
