"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { removeOffer } from "@/features/offers/actions";
import { readInput, removeItem, saveItem, type OfferItem } from "@/features/offers/model";
import { PHOTO_ORIGINAL_MAX, PHOTO_TYPES, shrinkPhoto } from "@/features/posts/images/photo-shrink";
import { useWork } from "@/ui/state/use-work";

import { markProductAction, saveProductAction, type ProductError, type ProductResult } from "./actions";

export type ProductDraft = { id: string | null; name: string; description: string; price: string; photo: string | null; file: Blob | null; onGoogle: boolean };
export type ProductNotice = { kind: "sample" } | { kind: "outdated" | "published"; id: string; name: string };
type Setup = { businessId: string | null; products: OfferItem[]; sample: boolean };

const EMPTY: ProductDraft = { id: null, name: "", description: "", price: "", photo: null, file: null, onGoogle: false };
const FAILED: ProductResult = { ok: false, error: "falhou" };

const draftOf = (item: OfferItem): ProductDraft => ({ id: item.id, name: item.name, description: item.description, price: item.price, photo: item.photo ?? null, file: null, onGoogle: item.onGoogle });

function formOf(draft: ProductDraft): FormData {
  const form = new FormData();
  form.set("name", draft.name);
  form.set("description", draft.description);
  form.set("price", draft.price);
  if (draft.file) form.set("photo", draft.file, "photo.jpg");
  if (!draft.photo) form.set("removePhoto", "on");
  return form;
}

export type ProductsState = ReturnType<typeof useProducts>;

export function useProducts({ businessId, products, sample }: Setup) {
  const router = useRouter();
  const [sampleItems, setSampleItems] = useState(products);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [guideId, setGuideId] = useState<string | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState<ProductError | null>(null);
  const [notice, setNotice] = useState<ProductNotice | null>(null);
  const [busy, start] = useWork();
  const items = sample ? sampleItems : products;

  function reset() {
    setError(null);
    setConfirmRemoval(false);
  }

  function edit(item: OfferItem | null) {
    reset();
    setGuideId(null);
    setDraft(item ? draftOf(item) : EMPTY);
  }

  function openGuide(id: string) {
    reset();
    setDraft(null);
    setGuideId(id);
  }

  function change(fields: Partial<ProductDraft>) {
    setDraft((current) => (current ? { ...current, ...fields } : current));
  }

  function choosePhoto(file: File) {
    setError(null);
    if (!PHOTO_TYPES.includes(file.type)) return setError("foto_tipo");
    if (file.size > PHOTO_ORIGINAL_MAX) return setError("foto_tamanho");
    start(async () => {
      try {
        const small = await shrinkPhoto(file);
        change({ file: small, photo: URL.createObjectURL(small) });
      } catch (reason) {
        setError(reason instanceof Error && reason.message === "foto_pequena" ? "foto_pequena" : "foto_falhou");
      }
    });
  }

  function run(send: () => Promise<ProductResult>, after: ProductNotice | null, inSample: () => OfferItem[] | null) {
    const settle = (shown: ProductNotice | null) => {
      setDraft(null);
      setGuideId(null);
      setNotice(shown);
    };
    if (sample) {
      setSampleItems(inSample() ?? sampleItems);
      return settle({ kind: "sample" });
    }
    start(async () => {
      const result = await send().catch(() => FAILED);
      if (!result.ok) return setError(result.error);
      settle(after);
      router.refresh();
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const read = readInput(draft);
    if (!read.ok) return setError(read.error);
    setError(null);
    const { id, name, photo, onGoogle } = draft;
    run(
      () => saveProductAction(businessId, id, formOf(draft)),
      id && onGoogle ? { kind: "outdated", id, name } : null,
      () => {
        const savedId = id ?? `local-${Date.now().toString(36)}`;
        return saveItem(items, id, read.input, savedId)?.map((item) => (item.id === savedId ? { ...item, photo: photo ?? undefined } : item)) ?? null;
      },
    );
  }

  function remove() {
    const id = draft?.id;
    if (!id) return;
    if (!confirmRemoval) return setConfirmRemoval(true);
    run(
      () => removeOffer(businessId, "products", id),
      null,
      () => removeItem(items, id),
    );
  }

  function mark(item: OfferItem, onGoogle: boolean) {
    setError(null);
    run(
      () => markProductAction(businessId, item.id, onGoogle),
      onGoogle ? { kind: "published", id: item.id, name: item.name } : null,
      () => items.map((one) => (one.id === item.id ? { ...one, onGoogle } : one)),
    );
  }

  const closeDraft = () => (busy ? undefined : setDraft(null));
  const closeGuide = () => (busy ? undefined : setGuideId(null));
  return { items, draft, guide: items.find((item) => item.id === guideId) ?? null, confirmRemoval, error, notice, busy, edit, openGuide, change, choosePhoto, save, remove, mark, closeDraft, closeGuide };
}
