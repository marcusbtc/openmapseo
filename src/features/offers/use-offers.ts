"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { removeOffer, saveOffer, type OfferError } from "@/features/offers/actions";
import { readInput, removeItem, saveItem, type OfferItem, type OfferKind } from "@/features/offers/model";

type Editing = { id: string | null; name: string; description: string; price: string; onGoogle: boolean };

export type OffersState = ReturnType<typeof useOffers>;

export function useOffers({ businessId, tipo, items: initialItems, exemplo, ilegivel }: { businessId: string | null; tipo: OfferKind; items: OfferItem[]; exemplo: boolean; ilegivel: boolean }) {
  const t = useTranslations("app.ofertas");
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState<OfferError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const canStore = !ilegivel;

  function open(item: OfferItem | null) {
    setError(null);
    setConfirmRemoval(false);
    setEditing(item ? { id: item.id, name: item.name, description: item.description, price: item.price, onGoogle: item.onGoogle } : { id: null, name: "", description: "", price: "", onGoogle: false });
  }

  function close() {
    if (busy) return;
    setEditing(null);
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const r = readInput(editing);
    if (!r.ok) {
      setError(r.erro);
      return;
    }
    setError(null);
    if (exemplo) {
      const nova = saveItem(items, editing.id, r.input, `local-${items.length + 1}-${Date.now().toString(36)}`);
      if (nova) setItems(nova);
      setNotice(t("sampleSave"));
      setEditing(null);
      return;
    }
    start(async () => {
      const res = await saveOffer(businessId, tipo, editing.id, r.input);
      if (!res.ok) {
        setError(res.erro);
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  function remove() {
    if (!editing?.id) return;
    if (!confirmRemoval) {
      setConfirmRemoval(true);
      return;
    }
    const id = editing.id;
    if (exemplo) {
      setItems(removeItem(items, id) ?? items);
      setNotice(t("sampleSave"));
      setEditing(null);
      return;
    }
    start(async () => {
      const res = await removeOffer(businessId, tipo, id);
      if (!res.ok) {
        setError(res.erro);
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  return { items, search, setSearch, editing, setEditing, confirmRemoval, error, notice, busy, canStore, open, close, save, remove };
}
