"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { useStart } from "@/features/businesses/use-start";
import type { LeadSource, OpenedList, SearchSummary } from "@/features/leads/run";
import type { SearchResponse } from "@/features/leads/flow";
import type { LeadDefaults } from "@/features/leads/defaults";
import { LIMIT_MAX, type LeadBusiness } from "@/features/leads/types";
import { useWork } from "@/ui/state/use-work";

import { openSearchAction, searchLeadsAction } from "./actions";
import type { LeadFilter } from "./lead-filters";

type AppError = Extract<SearchResponse, { ok: false }>["erro"] | "nao_achou";
type ListLabel = { term: string; city: string; source: LeadSource };

export type LeadsSetup = {
  initialBalance: number;
  history: SearchSummary[];
  cost: number;
  enabled: boolean;
  defaults: LeadDefaults;
  initialList: OpenedList | null;
};

export type LeadsSearch = ReturnType<typeof useLeadsSearch>;

export function useLeadsSearch({ initialBalance, defaults, initialList }: LeadsSetup) {
  const router = useRouter();
  const resultRef = useRef<HTMLElement>(null);
  const [term, setTerm] = useState(defaults.term ?? "");
  const [city, setCity] = useStart(defaults.city);
  const [country, setCountry] = useStart(defaults.country);
  const [limitText, setLimitText] = useState("100");
  const limit = Number(limitText);
  const limitOk = limitText.trim() !== "" && Number.isInteger(limit) && limit >= 1 && limit <= LIMIT_MAX;
  const [balance, setBalance] = useState(initialBalance);
  const [items, setItems] = useState<LeadBusiness[] | null>(initialList?.items ?? null);
  const [activeFilter, setActiveFilter] = useState<LeadFilter>("all");
  const [label, setLabel] = useState<ListLabel>(initialList ? { term: initialList.term, city: initialList.city, source: initialList.source } : { term: "", city: "", source: "search" });
  const [charged, setCharged] = useState<number | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [pending, start] = useWork();

  function show(list: LeadBusiness[], nextLabel: ListLabel) {
    setItems(list);
    setActiveFilter("all");
    setLabel(nextLabel);
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  function search() {
    setError(null);
    setCharged(null);
    const nextLabel: ListLabel = { term: term.trim(), city: city.trim(), source: "search" };
    start(async () => {
      const r = await searchLeadsAction({ term: nextLabel.term, city: nextLabel.city, country, limite: limit, chave: crypto.randomUUID() });
      if (!r.ok) {
        setError(r.erro);
        if (typeof r.balance === "number") setBalance(r.balance);
        return;
      }
      if (r.balance !== null) setBalance(r.balance);
      setCharged(r.cost);
      show(r.items, nextLabel);
      if (r.cost > 0) router.refresh();
    });
  }

  function open(searchQuery: SearchSummary) {
    setError(null);
    setCharged(null);
    start(async () => {
      const list = await openSearchAction(searchQuery.id);
      if (!list || list.length === 0) {
        setError("nao_achou");
        return;
      }
      show(list, { term: searchQuery.term, city: searchQuery.city, source: searchQuery.source });
    });
  }

  return {
    resultRef,
    term,
    setTerm,
    city,
    setCity,
    country,
    setCountry,
    limitText,
    setLimitText,
    limitOk,
    balance,
    items,
    activeFilter,
    setActiveFilter,
    label,
    charged,
    error,
    pending,
    search,
    open,
  };
}
