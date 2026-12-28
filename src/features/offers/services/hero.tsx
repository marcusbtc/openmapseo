"use client";

import { useTranslations } from "next-intl";

import type { OfferItem } from "@/features/offers/model";
import Link from "@/ui/app/link";
import { useCanWrite, WriterOnly } from "@/ui/app/writer";

import type { GoogleServices } from "../use-google-services";

import { ListingPreview } from "./listing-preview";
import type { GoogleStatus, ServiceStep } from "./model";

export type Rating = { value: number; total: number };

type HeroProps = {
  businessName: string;
  rating: Rating | null;
  items: readonly OfferItem[];
  status: GoogleStatus;
  step: ServiceStep;
  open: (item: OfferItem | null) => void;
  services: GoogleServices;
};

const CHIPS_SHOWN = 8;
const BLOCKS_SHOWN = 40;

function StepAction({ step, items, open, services }: Pick<HeroProps, "step" | "items" | "open" | "services">) {
  const ts = useTranslations("app.ofertas.services");
  const { googleBusy, readFromGoogle, prepareSubmit } = services;
  if (step === "connect" || step === "reconnect" || step === "link") {
    return (
      <Link className="oml-btn" href="/app/connections">
        {ts(`step.${step}`)}
      </Link>
    );
  }
  if (step === "read" || step === "send") {
    const sending = step === "send";
    return (
      <button type="button" className="oml-btn" disabled={googleBusy} aria-busy={googleBusy} onClick={sending ? prepareSubmit : readFromGoogle} {...(sending ? { "data-offers-send-google": "" } : { "data-offers-read-google": "" })}>
        {googleBusy ? ts("asking") : ts(`step.${step}`, { n: items.filter((i) => !i.onGoogle).length })}
      </button>
    );
  }
  const first = step === "describe" ? (items.find((i) => !i.description) ?? null) : null;
  return (
    <button type="button" className="oml-btn" aria-haspopup="dialog" onClick={() => open(first)}>
      {ts(`step.${step}`)}
    </button>
  );
}

function Score({ items, connected }: { items: readonly OfferItem[]; connected: boolean }) {
  const ts = useTranslations("app.ofertas.services");
  const onGoogle = items.filter((i) => i.onGoogle).length;
  const shown = connected ? onGoogle : items.length;
  const blocks = [...items].sort((a, b) => Number(b.onGoogle) - Number(a.onGoogle));
  return (
    <>
      <p className="sv-score">
        {shown}
        {connected ? <span>{ts("scoreOf", { total: items.length })}</span> : null}
      </p>
      <h2 className="sv-score-text" id="sv-standing">
        {connected ? ts("scoreGoogle", { total: items.length }) : ts("scoreList", { n: shown })}
      </h2>
      {connected && items.length <= BLOCKS_SHOWN ? (
        <span className="sv-bar" aria-hidden="true">
          {blocks.map((item) => (
            <i key={item.id} data-google={item.onGoogle ? "yes" : "no"} />
          ))}
        </span>
      ) : null}
    </>
  );
}

function OnlyHere({ items, open }: { items: readonly OfferItem[]; open: (item: OfferItem) => void }) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  const canWrite = useCanWrite();
  if (!items.length) return null;
  const rest = items.length - CHIPS_SHOWN;
  return (
    <section className="sv-only-here" aria-labelledby="sv-only-here">
      <h3 id="sv-only-here">{ts("onlyHereTitle", { n: items.length })}</h3>
      <ul>
        {items.slice(0, CHIPS_SHOWN).map((item) => (
          <li key={item.id}>
            <button type="button" className="sv-ghost" aria-haspopup="dialog" aria-label={canWrite ? t("editLabel", { name: item.name }) : undefined} disabled={!canWrite} onClick={() => open(item)}>
              {item.name}
            </button>
          </li>
        ))}
        {rest > 0 ? <li className="sv-rest">{ts("more", { n: rest })}</li> : null}
      </ul>
    </section>
  );
}

export function ServicesHero({ businessName, rating, items, status, step, open, services }: HeroProps) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  const connected = status === "connected";
  const listed = connected ? items.filter((i) => i.onGoogle) : items;
  return (
    <section className="oml-hero" aria-labelledby="sv-standing">
      <div className="oml-hero-panel">
        {items.length ? (
          <Score items={items} connected={connected} />
        ) : (
          <>
            <h2 className="sv-pitch" id="sv-standing">
              {ts("startTitle")}
            </h2>
            <p className="sv-score-text">{ts(connected ? "startConnected" : "startText")}</p>
          </>
        )}
        <WriterOnly>
          <div className="sv-panel-end">
            <p className="sv-quiet">{status === "sample" ? t("googleSample") : ts(`why.${step}`)}</p>
            <StepAction step={step} items={items} open={open} services={services} />
            {step === "read" ? (
              <button type="button" className="oml-btn2" aria-haspopup="dialog" onClick={() => open(null)}>
                {ts("add")}
              </button>
            ) : null}
          </div>
        </WriterOnly>
      </div>
      <div className="sv-stage">
        <ListingPreview businessName={businessName} rating={rating} items={listed} live={connected} />
        {connected ? <OnlyHere items={items.filter((i) => !i.onGoogle)} open={open} /> : null}
      </div>
    </section>
  );
}
