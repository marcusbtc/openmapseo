import { getLocale, getTranslations } from "next-intl/server";

import { listingState, type ListingBusiness, type ListingState } from "@/platform/google-business/google-listing";

import { GoogleListingEditor } from "./google-listing-editor";

const CONNECT = "/api/app/connect/google-empresa";

type ListingT = Awaited<ReturnType<typeof getTranslations<"app.fichaGoogle">>>;

function ledeOf(state: Exclude<ListingState, { tipo: "conectado" }>, t: ListingT): string {
  if (state.tipo === "desconectado") return t("connectLede");
  if (state.tipo === "sem_vinculo") return t("notLinked", { name: state.local });
  if (state.tipo === "caiu") return t("dropped");
  return t.has(`errors.${state.codigo}`) ? t(`errors.${state.codigo}`) : t("errors.indisponivel");
}

export async function GoogleListing({ accountId, business, podeEditar }: { accountId: string; business: ListingBusiness; podeEditar: boolean }) {
  const [state, t] = await Promise.all([listingState(accountId, business, await getLocale()), getTranslations("app.fichaGoogle")]);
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
        <GoogleListingEditor ficha={state.ficha} business={{ id: business.id, name: business.name }} podeEditar={podeEditar} />
      </section>
    );
  }

  const lede = ledeOf(state, t);
  return (
    <section className="oml-card fg-card" aria-labelledby="ficha-google-titulo" data-profile="google-listing" data-listing-google={state.tipo}>
      <div className="oml-col fg-head">
        {title}
        <p className="oml-s">
          {lede}
          {state.tipo !== "desconectado" && state.tipo !== "sem_vinculo" ? ` ${t("profile", { local: state.local })}` : null}
        </p>
      </div>
      {podeEditar ? (
        <div className="oml-row">
          <a className="oml-btn2" href={state.oauth && state.tipo !== "sem_vinculo" ? CONNECT : "/app/connections"} data-connect-google="">
            {state.tipo === "sem_vinculo" ? t("linkInConnections") : state.oauth ? t("connect") : t("openConnections")}
          </a>
        </div>
      ) : null}
    </section>
  );
}
