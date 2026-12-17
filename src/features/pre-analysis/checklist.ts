import type { Listing, ItemAsk, ItemAskId } from "./types";

function full(value: string | null): boolean {
  return Boolean(value && value.trim());
}

function item(id: ItemAskId, ready: boolean): ItemAsk {
  return { id, estado: ready ? "pronto" : "pendente" };
}

export function checklistDe(listing: Listing): ItemAsk[] {
  return [
    item("descricao", full(listing.descricao)),
    item("servicos", listing.servicos.length > 0),
    item("atributos", listing.atributos.length > 0),
    item("horario", Boolean(listing.horario?.length)),
    item("faq-no-site", listing.faqNoSite),
  ];
}
