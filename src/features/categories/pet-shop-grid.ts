import type { GridBusiness, CategoriesProfile, GridPoint } from "./analyze";

type Band = { de: number; ate: number; slot: 0 | 1 | 2; principal: string; extras?: readonly string[] };

const BANDS: readonly Band[] = [
  { de: 1, ate: 5, slot: 0, principal: "Pet shop", extras: ["Tosador de animais", "Creche para cães"] },
  { de: 6, ate: 22, slot: 0, principal: "Pet shop", extras: ["Tosador de animais"] },
  { de: 23, ate: 31, slot: 0, principal: "Pet shop" },
  { de: 1, ate: 30, slot: 1, principal: "Clínica veterinária" },
  { de: 1, ate: 30, slot: 2, principal: "Hotel para animais" },
  { de: 31, ate: 31, slot: 1, principal: "Banho e tosa" },
  { de: 31, ate: 31, slot: 2, principal: "Pet hotel" },
  { de: 32, ate: 49, slot: 0, principal: "Banho e tosa" },
  { de: 32, ate: 49, slot: 1, principal: "Pet hotel" },
  { de: 32, ate: 42, slot: 2, principal: "Banho e tosa" },
  { de: 43, ate: 49, slot: 2, principal: "Pet hotel" },
];

function business(n: number, slot: 0 | 1 | 2): GridBusiness {
  const band = BANDS.find((f) => f.slot === slot && n >= f.de && n <= f.ate);
  if (!band) throw new Error(`Missing band for point ${n}, slot ${slot}.`);
  return { nome: `Negócio ${slot + 1} do ponto ${n}`, principal: band.principal, extras: band.extras ?? [] };
}

export const gradePetShop: readonly GridPoint[] = Array.from({ length: 49 }, (_, i) => ({
  id: `p${String(i + 1).padStart(2, "0")}`,
  top3: [business(i + 1, 0), business(i + 1, 1), business(i + 1, 2)],
}));

export const petShopProfile: CategoriesProfile = { principal: "Clínica veterinária", extras: ["Hotel para animais"] };

export const petShopKeyword = "banho e tosa";

export const keywordPoint: GridPoint = {
  id: "palavra",
  top3: [
    { nome: "Banho e Tosa Patinhas", principal: "Banho e tosa", extras: ["Pet shop"] },
    { nome: "Pet Shop Amigo Fiel", principal: "Pet shop", extras: ["Tosador de animais"] },
    { nome: "Espaço Pet Bem Cuidado", principal: "Banho e tosa", extras: [] },
  ],
};
