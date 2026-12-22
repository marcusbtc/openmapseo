import { getLocale, getMessages, getTranslations } from "next-intl/server";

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
  const [state, messages, tm] = await Promise.all([editState(user.accountId, language), getMessages(), getTranslations("app.motores")]);
  const texts = (messages as unknown as { app: { postagensGoogle: EditorTexts } }).app.postagensGoogle;

  if (state.tipo === "conectado") {
    const card: CardTexts = { noImage: tm("pNoImage"), imageBroken: tm("pImageBroken"), imageAlt: tm.raw("pImageAlt") as string, open: tm("pOpen") };
    return (
      <section className="oml-card cx-post-google" aria-labelledby="editar-google-titulo">
        <h2 id="editar-google-titulo" className="oml-h2 cx-post-google-title">
          {texts.title}
        </h2>
        <EditorGoogle local={state.local} postagens={state.postagens} texts={texts} cartao={card} idioma={language} />
      </section>
    );
  }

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
