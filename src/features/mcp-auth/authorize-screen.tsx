import Link from "next/link";
import { redirect } from "next/navigation";

import { INSTALL_SCOPE } from "@/platform/auth/agents/account-scopes";

import { approveAgent, declineAgent } from "./consent-actions";
import { searchQuery, type Search } from "./consent-query";
import { OAuthFrame, OAuthMessage } from "./frame";
import { shownScopes } from "@/platform/auth/agents/oauth-scopes";
import { SIGN_IN_HANDOFF_PATH } from "@/platform/auth/agents/paths";
import { signedInPerson, type Person } from "./person";
import { isLocalRedirect, redirectHost } from "@/platform/auth/agents/redirect-uri";
import { PendingButton } from "@/ui/state/action-form";
import { agentClient } from "./store";
import { oauthTexts, type Translate } from "./texts";

type ConsentRequest = { clientName: string; redirectUri: string; scopes: string[]; signed: string };

function Decision({ signed, t, approve }: { signed: string; t: Translate; approve: boolean }) {
  return (
    <form className="ma-actions">
      <input type="hidden" name="oauth_query" value={signed} />
      {approve ? (
        <PendingButton className="oml-btn" formAction={approveAgent}>
          {t("consent.approve")}
        </PendingButton>
      ) : null}
      <PendingButton className="oml-btn2" formAction={declineAgent}>
        {approve ? t("consent.cancel") : t("role.back")}
      </PendingButton>
    </form>
  );
}

function Consent({ t, request, person }: { t: Translate; request: ConsentRequest; person: Person }) {
  const local = isLocalRedirect(request.redirectUri);
  const host = redirectHost(request.redirectUri);
  const words = request.scopes.includes(INSTALL_SCOPE) ? "consent.install" : "consent";
  return (
    <section className="oml-card" aria-labelledby="ma-title">
      <div className="oml-col ma-head">
        <h1 className="oml-h1 ma-title" id="ma-title">
          {t("consent.title", { client: request.clientName })}
        </h1>
        <p className="oml-p">{t(`${words}.lede`, { client: request.clientName })}</p>
      </div>
      <dl className="oml-soft ma-facts">
        <div>
          <dt className="oml-s">{t("consent.returnsTo")}</dt>
          <dd>
            {local ? `${t("consent.localApp")} ` : null}
            <span className="oml-mono">{host}</span>
          </dd>
        </div>
        <div>
          <dt className="oml-s">{t("consent.account")}</dt>
          <dd>{t("consent.signedInAs", { account: person.accountName ?? person.name, email: person.email })}</dd>
        </div>
      </dl>
      {local ? (
        <p className="oml-notice" data-tone="warn">
          {t(`${words}.localWarning`)}
        </p>
      ) : null}
      <div className="oml-col ma-scopes">
        <h2 className="oml-h3">{t("consent.canTitle")}</h2>
        <ul>
          {shownScopes(request.scopes).map((scope) => (
            <li key={scope}>{t(`consent.scope.${scope}`)}</li>
          ))}
        </ul>
      </div>
      <p className="oml-s">{t(`${words}.revokeNote`)}</p>
      <Decision signed={request.signed} t={t} approve />
    </section>
  );
}

async function consentRequest(search: Search): Promise<ConsentRequest | null> {
  const params = searchQuery(search);
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  if (!clientId || !redirectUri || !params.get("sig")) return null;
  const client = await agentClient(clientId);
  if (!client) return null;
  return { clientName: client.name, redirectUri, scopes: (params.get("scope") ?? "").split(/\s+/).filter(Boolean), signed: params.toString() };
}

export async function AuthorizeScreen({ search }: { search: Search }) {
  const { t, frame } = await oauthTexts();
  const busy = search.busy === "1";
  const request = busy ? null : await consentRequest(search);
  if (!request) {
    const visitor = busy ? null : await signedInPerson();
    return (
      <OAuthFrame texts={frame}>
        <OAuthMessage title={t(busy ? "busy.title" : "invalid.title")} lede={t(busy ? "busy.lede" : "invalid.lede")}>
          {busy || visitor?.mayConnect === false ? null : (
            <Link className="oml-btn" href="/app/connections">
              {t("invalid.next")}
            </Link>
          )}
        </OAuthMessage>
      </OAuthFrame>
    );
  }
  const person = await signedInPerson();
  if (!person) redirect(`${SIGN_IN_HANDOFF_PATH}?${request.signed}`);
  return (
    <OAuthFrame texts={frame}>
      {person.mayConnect ? (
        <Consent t={t} request={request} person={person} />
      ) : (
        <OAuthMessage title={t("role.title")} lede={t("role.lede", { account: person.accountName ?? person.name })}>
          <Decision signed={request.signed} t={t} approve={false} />
        </OAuthMessage>
      )}
    </OAuthFrame>
  );
}
