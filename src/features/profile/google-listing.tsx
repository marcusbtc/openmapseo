import { getLocale, getTranslations } from "next-intl/server";

import { listingState } from "@/platform/google-business/google-listing";

import { GoogleListingEditor } from "./google-listing-editor";

const CONNECT = "/api/app/connect/google-empresa";

export async function GoogleListing({ accountId, podeEditar }: { accountId: string; podeEditar: boolean }) {
  const [state, t] = await Promise.all([listingState(accountId, await getLocale()), getTranslations("app.fichaGoogle")]);
  const title = (
    <h2 className="oml-h2" id="ficha-google-titulo">
      {t("title")}
    </h2>
  );

  if (state.tipo === "conectado") {
    return (
      <section className="oml-card fg-card" aria-labelledby="ficha-google-titulo" data-profile="google-listing">
        <div className="oml-col fg-head">
          {title}
          <p className="oml-s">{t("lede")}</p>
        </div>
        <GoogleListingEditor ficha={state.ficha} local={state.local} podeEditar={podeEditar} />
      </section>
    );
  }

  const lede = state.tipo === "desconectado" ? t("connectLede") : state.tipo === "caiu" ? t("dropped") : t.has(`errors.${state.codigo}`) ? t(`errors.${state.codigo}`) : t("errors.indisponivel");
  return (
    <section className="oml-card fg-card" aria-labelledby="ficha-google-titulo" data-profile="google-listing" data-listing-google={state.tipo}>
      <div className="oml-col fg-head">
        {title}
        <p className="oml-s">
          {lede}
          {state.tipo !== "desconectado" ? ` ${t("profile", { local: state.local })}` : null}
        </p>
      </div>
      {podeEditar ? (
        <div className="oml-row">
          <a className="oml-btn2" href={state.oauth ? CONNECT : "/app/connections"} data-connect-google="">
            {state.oauth ? t("connect") : t("openConnections")}
          </a>
        </div>
      ) : null}
    </section>
  );
}
