import type { Translate } from "@/features/health/types";
import type { GoogleLink } from "@/platform/google-business/replies";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";

const CONNECT = "/api/app/connect/google-empresa";

export type GoogleGap = "dropped" | "disconnected" | "notLinked";

const SAID_BY_THE_GAP: Record<GoogleGap, readonly string[]> = {
  dropped: ["errors.g_token", "errors.sem_google"],
  disconnected: ["errors.g_token", "errors.sem_google"],
  notLinked: ["errors.sem_google"],
};

export function googleGap(google: GoogleLink, location: string | null): GoogleGap | null {
  if (google.type === "caiu") return "dropped";
  if (google.type === "desconectado") return "disconnected";
  return location === null ? "notLinked" : null;
}

export function errorBesideGap(error: string | null, gap: GoogleGap | null): string | null {
  return error && gap && SAID_BY_THE_GAP[gap].includes(error) ? null : error;
}

function ConnectGoogle({ google, className, t }: { google: GoogleLink; className?: string; t: Translate }) {
  if (google.type === "conectado") {
    return (
      <OpenOnly to="/app/connections" instead={<AskManager className={className} />}>
        <Link className="oml-btn" href="/app/connections">
          {t("openConnections")}
        </Link>
      </OpenOnly>
    );
  }
  return (
    <OpenOnly to={CONNECT} instead={<AskManager className={className} />}>
      <a className="oml-btn" href={google.oauth ? CONNECT : "/app/connections"} data-connect-google="">
        {t("connectGoogle")}
      </a>
    </OpenOnly>
  );
}

const GAP_TEXTS: Record<GoogleGap, { alone: string; beside: string }> = {
  dropped: { alone: "googleDropped", beside: "googleDropped" },
  disconnected: { alone: "emptyDisconnected", beside: "notConnected" },
  notLinked: { alone: "notLinked", beside: "notLinked" },
};

export function GoogleGapNotice({ gap, google, name, alone, t }: { gap: GoogleGap; google: GoogleLink; name: string; alone: boolean; t: Translate }) {
  const text = t(GAP_TEXTS[gap][alone ? "alone" : "beside"], { name });
  if (alone && gap !== "dropped") {
    return (
      <section className="oml-empty" data-google-gap={gap}>
        <p className="oml-p">{text}</p>
        <ConnectGoogle google={google} className="oml-s" t={t} />
      </section>
    );
  }
  return (
    <div className="oml-notice" data-tone={gap === "dropped" ? "warn" : undefined} data-google-gap={gap}>
      <OpenOnly
        to={CONNECT}
        instead={
          <p>
            {text} <AskManager />
          </p>
        }
      >
        <p>{text}</p>
        <ConnectGoogle google={google} t={t} />
      </OpenOnly>
    </div>
  );
}

export function ReviewsWithoutBusiness({ google, t, inboxT }: { google: GoogleLink; t: Translate; inboxT: Translate }) {
  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")} />
      {google.type === "conectado" ? (
        <section className="oml-empty">
          <p className="oml-p">{inboxT("emptyProfiles")}</p>
          <OpenOnly to="/app/connections/businesses" instead={<AskManager className="oml-s" />}>
            <Link className="oml-btn" href="/app/connections/businesses">
              {inboxT("connectProfiles")}
            </Link>
          </OpenOnly>
        </section>
      ) : (
        <GoogleGapNotice gap={google.type === "caiu" ? "dropped" : "disconnected"} google={google} name="" alone t={t} />
      )}
    </div>
  );
}
