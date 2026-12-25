import type { Translate } from "@/features/health/types";
import type { GoogleLink } from "@/platform/google-business/replies";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

const CONNECT = "/api/app/connect/google-empresa";

type NotConnected = Exclude<GoogleLink, { type: "conectado" }>;

export function ConnectGoogle({ google, t }: { google: NotConnected; t: Translate }) {
  return (
    <a className="oml-btn" href={google.oauth ? CONNECT : "/app/connections"} data-connect-google="">
      {t("connectGoogle")}
    </a>
  );
}

export function ReviewsWithoutBusiness({ google, t, inboxT }: { google: GoogleLink; t: Translate; inboxT: Translate }) {
  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")} />
      <section className="oml-empty">
        <p className="oml-p">{google.tipo === "conectado" ? inboxT("emptyProfiles") : t("emptyDisconnected")}</p>
        {google.tipo === "conectado" ? (
          <Link className="oml-btn" href="/app/connections/businesses">
            {inboxT("connectProfiles")}
          </Link>
        ) : (
          <ConnectGoogle google={google} t={t} />
        )}
      </section>
    </div>
  );
}
