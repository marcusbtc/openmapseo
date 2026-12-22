import { paraCsv } from "@/features/leads/csv";
import type { LeadBusiness } from "@/features/leads/types";

export function downloadCsv(items: readonly LeadBusiness[], name: string) {
  const url = URL.createObjectURL(new Blob([paraCsv(items)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function fileName(term: string, city: string): string {
  const base = `${term} ${city}`
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `leads-${base || "busca"}.csv`;
}
