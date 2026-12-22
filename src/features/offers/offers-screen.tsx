"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";

import { readGoogleServices, prepareGoogleServicesSubmit, saveGoogleListing } from "@/features/profile/google-listing-actions";
import { removeOffer, saveOffer, type OfferError } from "@/features/offers/actions";
import type { GoogleService } from "@/platform/google-business/listing";
import { DESCRIPTION_MAX, filter, readInput, removeItem, summarize, saveItem, type OfferItem, type OfferKind } from "@/features/offers/model";
import { PageHeader } from "@/ui/app/page-header";


type Editing = { id: string | null; name: string; description: string; price: string; onGoogle: boolean };

export type GoogleOffers = { tipo: "desconectado" | "caiu" | "conectado" } | null;

type Delivery = { novos: GoogleService[]; servicos: GoogleService[]; assinatura: string; estruturados: number };

export function OffersScreen({
  tipo,
  items: initialItems,
  businessName,
  exemplo,
  ilegivel = false,
  google = null,
}: {
  tipo: OfferKind;
  items: OfferItem[];
  businessName: string;
  exemplo: boolean;
  ilegivel?: boolean;
  google?: GoogleOffers;
}) {
  const t = useTranslations("app.ofertas");
  const tOffers = useTranslations("app.offers");
  const tt = useTranslations(`app.ofertas.${tipo}`);
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState<OfferError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const panel = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const idGoogle = useId();
  const canStore = !ilegivel;
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [googleNotice, setGoogleNotice] = useState<{ ok: boolean; texto: string } | null>(null);
  const [googleBusy, startGoogle] = useTransition();
  const comGoogle = tipo === "services" && !exemplo && google?.tipo === "conectado" && canStore;
  const showGoogle = tipo === "services" || exemplo;
  const googleError = (code: string) => (t.has(`erroGoogle.${code}`) ? t(`erroGoogle.${code}`) : t("erroGoogle.indisponivel"));

  function readFromGoogle() {
    setGoogleNotice(null);
    setDelivery(null);
    startGoogle(async () => {
      const r = await readGoogleServices().catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, texto: googleError(r.erro) });
      setGoogleNotice({ ok: true, texto: t("readDone", { added: r.added, total: r.onGoogle }) });
      router.refresh();
    });
  }

  function prepareSubmit() {
    setGoogleNotice(null);
    startGoogle(async () => {
      const r = await prepareGoogleServicesSubmit().catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) {
        setDelivery(null);
        if (r.erro === "nada") router.refresh();
        return setGoogleNotice({ ok: r.erro === "nada", texto: googleError(r.erro) });
      }
      setDelivery({ novos: r.novos, servicos: r.servicos, assinatura: r.assinatura, estruturados: r.estruturados });
    });
  }

  function confirmSend(e: Delivery) {
    startGoogle(async () => {
      const r = await saveGoogleListing({ servicos: e.servicos }, e.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setGoogleNotice({ ok: false, texto: googleError(r.erro) });
      setDelivery(null);
      setGoogleNotice({ ok: true, texto: t("sendDone", { n: e.novos.length }) });
      router.refresh();
    });
  }

  useEffect(() => {
    const d = panel.current;
    if (!d) return;
    if (editing && !d.open) d.showModal();
    if (!editing && d.open) d.close();
  }, [editing]);

  const summary = summarize(items);
  const visible = filter(items, search);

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
      const res = await saveOffer(tipo, editing.id, r.input);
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
      const res = await removeOffer(tipo, id);
      if (!res.ok) {
        setError(res.erro);
        return;
      }
      setEditing(null);
      router.refresh();
    });
  }

  const addButton = (
    <button type="button" className="oml-btn" onClick={() => open(null)} disabled={!canStore}>
      {tt("add")}
    </button>
  );
  const readGoogleButton = (empty: boolean) =>
    tipo === "products" ? null : (
      <button type="button" className="oml-btn2" disabled={!comGoogle || googleBusy} aria-busy={googleBusy} aria-describedby={idGoogle} onClick={readFromGoogle} data-offers-read-google="">
        {empty ? t("readGoogle") : t("readGoogleAgain")}
      </button>
    );
  const googleRating =
    tipo === "products" ? (
      tt("googleNote")
    ) : exemplo ? (
      t("googleSample")
    ) : google?.tipo === "conectado" ? (
      t("googleConnected")
    ) : (
      <>
        {google?.tipo === "caiu" ? t("googleDropped") : t("googleConnect")} <Link href="/app/connections">{t("googleConnectLink")}</Link>
      </>
    );

  return (
    <div className="oml-page" data-type={tipo}>
      <PageHeader title={tt("title")} lede={tt("lede", { name: businessName })}>
        {items.length ? (
          <>
            {readGoogleButton(false)}
            {addButton}
          </>
        ) : null}
      </PageHeader>

      {exemplo ? <p className="oml-s">{t("sampleNote")}</p> : null}
      {ilegivel ? (
        <p className="oml-p oml-bad" role="alert">
          {t("unreadable")}
        </p>
      ) : null}
      {notice ? (
        <p className="oml-s" role="status">
          {notice}
        </p>
      ) : null}
      {googleNotice ? (
        <p className={`oml-s ${googleNotice.ok ? "oml-ok" : "oml-bad"}`} role={googleNotice.ok ? "status" : "alert"} data-offers-notice-google="">
          {googleNotice.texto}
        </p>
      ) : null}

      {items.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{tt("emptyBody")}</p>
          <div className="oml-row">
            {addButton}
            {readGoogleButton(true)}
          </div>
          {tipo === "services" && !comGoogle ? (
            <p className="oml-s" id={idGoogle}>
              {googleRating}
            </p>
          ) : null}
        </section>
      ) : (
        <>
          <section className="oml-card" aria-label={tt("title")}>
            <div className="oml-row oml-sp">
              <span className="oml-s cx-offers-n">
                {[
                  tt("count", { n: visible.length }),
                  showGoogle ? t("statOnGoogle", { n: summary.onGoogle }) : null,
                  summary.withoutDescription ? t("statNoDescription", { n: summary.withoutDescription }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <input
                className="oml-in cx-offers-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tt("search")}
                aria-label={tt("search")}
              />
            </div>
            {visible.length ? (
              <div className="oml-t-scroll" role="region" tabIndex={0} aria-label={tt("title")}>
                <table className="oml-t">
                  <thead>
                    <tr>
                      <th scope="col">{t("colName")}</th>
                      <th scope="col">{t("colPrice")}</th>
                      {showGoogle ? <th scope="col">{t("colGoogle")}</th> : null}
                      <th scope="col">
                        <span className="cx-only-reader">{t("edit")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="cx-offers-name">
                              <span className="cx-offers-name-title">{item.name}</span>
                              {item.description ? (
                                <span className="oml-s cx-offers-desc">{item.description}</span>
                              ) : (
                                <span className="oml-s oml-warn cx-offers-desc">{t("noDescription")}</span>
                              )}
                          </div>
                        </td>
                        <td className="oml-s cx-offers-price">{item.price || t("noPrice")}</td>
                        {showGoogle ? <td className={item.onGoogle ? "oml-s oml-ok" : "oml-s"}>{item.onGoogle ? t("onGoogle") : t("notOnGoogle")}</td> : null}
                        <td className="cx-offers-action">
                          <button
                            type="button"
                            className="oml-btn3 oml-sm"
                            aria-haspopup="dialog"
                            aria-label={t("editLabel", { name: item.name })}
                            onClick={() => open(item)}
                            disabled={!canStore}
                          >
                            {t("edit")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="oml-s">{tt("noResults")}</p>
            )}
            {tipo === "services" && summary.offGoogle && !delivery ? (
              <div className="oml-row cx-offers-footer">
                <button
                  type="button"
                  className="oml-btn2 oml-sm"
                  disabled={!comGoogle || googleBusy}
                  aria-busy={googleBusy}
                  aria-describedby={idGoogle}
                  onClick={prepareSubmit}
                  data-offers-send-google=""
                >
                  {t("sendToGoogle", { n: summary.offGoogle })}
                </button>
                <span className="oml-s">{tt("sendHint")}</span>
              </div>
            ) : null}
            {delivery ? (
              <div className="oml-col cx-offers-send" data-offers-confirm-google="">
                <h2 className="oml-h3">{t("sendConfirmTitle", { n: delivery.novos.length })}</h2>
                <ul className="cx-offers-send-list">
                  {delivery.novos.map((s, idx) => (
                    <li key={`${s.nome}-${idx}`}>
                      <strong>{s.nome}</strong>
                      {s.descricao ? <span className="oml-s"> · {s.descricao}</span> : null}
                    </li>
                  ))}
                </ul>
                <p className="oml-s">{t("sendConfirmText", { n: delivery.servicos.length - delivery.novos.length, structured: delivery.estruturados })}</p>
                <div className="oml-row">
                  <button type="button" className="oml-btn" disabled={googleBusy} aria-busy={googleBusy} onClick={() => confirmSend(delivery)} data-offers-confirm-send="">
                    {googleBusy ? t("sending") : t("sendConfirm")}
                  </button>
                  <button type="button" className="oml-btn3" disabled={googleBusy} onClick={() => setDelivery(null)}>
                    {t("cancel")}
                  </button>
                </div>
              </div>
            ) : null}
            <p className="oml-s" id={idGoogle}>
              {googleRating}
            </p>
          </section>
        </>
      )}

      <dialog ref={panel} className="oml-dialog cx-offers-dialog" aria-labelledby={titleId} onClose={() => setEditing(null)} onCancel={(e) => busy && e.preventDefault()}>
        {editing ? (
          <form className="oml-col cx-offers-form" onSubmit={save} noValidate>
            <div className="oml-row oml-sp cx-offers-form-top">
              <div className="oml-col cx-offers-form-title">
                <h2 className="oml-h2" id={titleId}>
                  {editing.id ? tt("editTitle") : tt("newTitle")}
                </h2>
                {showGoogle ? <p className="oml-s">{editing.onGoogle ? t("onGoogle") : t("notOnGoogle")}</p> : null}
              </div>
              <button type="button" className="oml-btn3 cx-offers-close" onClick={close} aria-label={t("close")}>
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
            <label className="oml-lb">
              {t("name")}
              <input className="oml-in" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required autoFocus />
            </label>
            <label className="oml-lb">
              {t("description")}
              <textarea className="oml-in" rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              <span className="oml-hint">{t("charCount", { n: [...editing.description.trim()].length, max: DESCRIPTION_MAX })}</span>
            </label>
            <details className="cx-offers-more" open={Boolean(editing.price) || undefined}>
              <summary>{t("priceOptional")}</summary>
              <label className="oml-lb cx-offers-price">
                {t("price")}
                <span className="oml-hint">{tt("priceHint")}</span>
                <input className="oml-in" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} placeholder={tOffers("pricePlaceholder")} />
              </label>
            </details>
            {error ? (
              <p className="oml-s oml-bad" role="alert">
                {t(`erros.${error}`)}
              </p>
            ) : null}
            <div className="oml-row oml-sp cx-offers-form-footer">
              {editing.id ? (
                <button type="button" className="oml-btn3 oml-bad" onClick={remove} disabled={busy}>
                  {busy && confirmRemoval ? t("removing") : confirmRemoval ? t("removeConfirm") : t("remove")}
                </button>
              ) : (
                <span />
              )}
              <div className="oml-row">
                <button type="button" className="oml-btn3" onClick={close} disabled={busy}>
                  {t("cancel")}
                </button>
                <button type="submit" className="oml-btn" disabled={busy}>
                  {busy && !confirmRemoval ? t("saving") : t("save")}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
