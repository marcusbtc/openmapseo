export type PriceRow = {
  acao: "grade" | "palavra" | "perfil" | "reserva_adicionais";
  charge: number;
  pendente: number | null;
};

export type PriceAction = PriceRow["acao"];

const TABLE = {
  grade: { charge: 0, pendente: null },
  palavra: { charge: 5, pendente: 8 },
  perfil: { charge: 5, pendente: 8 },
  reserva_adicionais: { charge: 3, pendente: 6 },
} as const satisfies Record<PriceAction, Omit<PriceRow, "acao">>;

export function price(action: PriceAction): PriceRow {
  return { acao: action, ...TABLE[action] };
}

const PRICE_ORDER = ["grade", "palavra", "perfil", "reserva_adicionais"] as const;
type PriceOutOfOrder = Exclude<PriceAction, (typeof PRICE_ORDER)[number]>;
const _fullOrder: PriceOutOfOrder extends never ? true : PriceOutOfOrder = true;
void _fullOrder;

export const PRICES: readonly PriceRow[] = PRICE_ORDER.map(price);
