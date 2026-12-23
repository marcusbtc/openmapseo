import Link from "next/link";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { businessForPage } from "@/features/businesses/scoped-business";
import { editState } from "@/platform/google-business/posts";
import { requireUser } from "@/platform/auth/session";

import type { CardTexts } from "./post-card";
import { EditorGoogle } from "./google-editor";
import type { EditorTexts } from "./use-google-post-editor";

import "./posts.css";

const CONNECT = "/api/app/connect/google-empresa";

export async function GoogleEdit() {
  const user = await requireUser();
  const language = await getLocale();
  const [shown, messages, tm] = await Promise.all([businessForPage(undefined), getMessages(), getTranslations("app.motores")]);
  const texts = (messages as unknown as { app: { postagensGoogle: EditorTexts } }).app.postagensGoogle;
  const business = shown.state === "found" ? shown.business : null;
  if (business && !business.googleLocation) return <NotLinked title={texts.title} lede={texts.notLinked.replace("{name}", () => business.name)} link={texts.openConnections} />;
  const state = await editState(user.accountId, language, business?.googleLocation);

  if (state.tipo === "conectado" && business) {
    const card: CardTexts = { noImage: tm("pNoImage"), imageBroken: tm("pImageBroken"), imageAlt: tm.raw("pImageAlt") as string, open: tm("pOpen") };
    return (
      <section className="oml-card cx-post-google" aria-labelledby="editar-google-titulo">
        <h2 id="editar-google-titulo" className="oml-h2 cx-post-google-title">
          {texts.title}
        </h2>
        <EditorGoogle profileId={business.id} local={business.name} postagens={state.postagens} texts={texts} cartao={card} idioma={language} />
      </section>
    );
  }

  if (state.tipo === "conectado") return <NotLinked title={texts.title} lede={texts.connectLede} link={texts.openConnections} />;
  const lede = state.tipo === "desconectado" ? texts.connectLede : state.tipo === "caiu" ? texts.dropped : (texts.errors[state.codigo] ?? texts.errors.indisponivel);
  return (
    <section className="oml-card cx-post-google" aria-labelledby="editar-google-titulo" data-editor-google={state.tipo}>
      <div className="cx-post-connect">
        <h2 id="editar-google-titulo" className="oml-h2 cx-post-google-title">
          {texts.title}
        </h2>
        <p className="oml-s">
          {lede}
          {state.tipo !== "desconectado" ? ` ${texts.profile.replace("{local}", state.local)}` : null}
        </p>
      </div>
      <div className="oml-row">
        <a className="oml-btn2" href={state.oauth ? CONNECT : "/app/connections"} data-connect-google="">
          {state.oauth ? texts.connect : texts.openConnections}
        </a>
      </div>
    </section>
  );
}

function NotLinked({ title, lede, link }: { title: string; lede: string; link: string }) {
  return (
    <section className="oml-card cx-post-google" aria-labelledby="editar-google-titulo" data-editor-google="not-linked">
      <div className="cx-post-connect">
        <h2 id="editar-google-titulo" className="oml-h2 cx-post-google-title">
          {title}
        </h2>
        <p className="oml-s">{lede}</p>
      </div>
      <div className="oml-row">
        <Link className="oml-btn2" href="/app/connections">
          {link}
        </Link>
      </div>
    </section>
  );
}
