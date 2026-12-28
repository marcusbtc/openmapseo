import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { creditsNow, type Shown, type ShownReply } from "@/features/account-api/agent-set/approval-question";
import { waitingWith, type WaitingRequest } from "@/features/account-api/agent-set/approval-request";
import { readBalance } from "@/features/gbp/balance";
import { APPROVAL_PATH, CONNECTED_AGENTS_PATH, SIGN_IN_HANDOFF_PATH } from "@/platform/auth/agents/paths";
import { formatDate } from "@/platform/i18n/dates";

import { approveRequests, declineRequests } from "./approval-actions";
import { OAuthFrame, OAuthMessage } from "./frame";
import { signedInPerson } from "./person";
import { PendingButton } from "@/ui/state/action-form";
import { oauthTexts, type Translate } from "./texts";

type Search = { id?: string | string[]; done?: string | string[] };
type Words = { t: Translate; locale: string };

const FREQUENCIES = new Set(["daily", "weekly", "biweekly", "monthly"]);

function titleOf(shown: Shown, t: Translate): string {
  if (shown.kind === "other") return t.has(`approval.toolName.${shown.tool}`) ? t(`approval.toolName.${shown.tool}`) : t(`approval.act.${shown.act}`);
  return t(`approval.kind.${shown.kind}`);
}

function costOf(shown: Shown, t: Translate): string | null {
  if (shown.kind === "campaign") return t("approval.costEachRun", { credits: shown.credits, monthly: shown.monthly });
  if (shown.kind === "measure" || (shown.kind === "other" && shown.credits !== null)) return t("approval.cost", { credits: shown.credits! });
  return null;
}

function Reply({ reply, t }: { reply: ShownReply; t: Translate }) {
  return (
    <li>
      <p className="oml-s">{reply.author ? t("approval.replyTo", { author: reply.author, stars: reply.stars ?? 0, business: reply.business ?? "" }) : t("approval.replyUnknown")}</p>
      <blockquote>{reply.text}</blockquote>
    </li>
  );
}

function Facts({ shown, t, locale }: { shown: Shown } & Words) {
  if (shown.kind === "replies") return <ul className="ma-replies">{shown.replies.map((reply, at) => <Reply key={at} reply={reply} t={t} />)}</ul>;
  if (shown.kind === "post") {
    const when = t("approval.when", { day: formatDate(new Date(`${shown.day}T12:00:00Z`), locale, { dateStyle: "long", timeZone: "UTC" }), time: shown.time });
    return (
      <>
        <p className="oml-s">{[shown.business ?? t("approval.onlyBusiness"), when].join(" · ")}</p>
        <blockquote>
          <strong>{shown.title}</strong>
          <br />
          {shown.text}
        </blockquote>
      </>
    );
  }
  if (shown.kind === "other") {
    return (
      <>
        {shown.about || shown.business ? <p className="oml-p">{[shown.about, shown.business].filter(Boolean).join(" · ")}</p> : null}
        <dl className="ma-details">
          {t.has(`approval.toolName.${shown.tool}`) ? null : (
            <div>
              <dt className="oml-s">{t("approval.tool")}</dt>
              <dd className="oml-mono">{shown.tool}</dd>
            </div>
          )}
          {shown.details.filter(([name]) => name !== "id" || !shown.about).map(([name, value]) => (
            <div key={name}>
              <dt className="oml-s oml-mono">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {shown.price && shown.credits === null ? <p className="oml-s" lang="en">{shown.price}</p> : null}
      </>
    );
  }
  const often = shown.kind === "campaign" && FREQUENCIES.has(shown.frequency) ? `${t(`approval.frequency.${shown.frequency}`)}. ${t(shown.startsNow ? "approval.startsNow" : "approval.startsLater")}` : null;
  return (
    <>
      <p className="oml-p">{t("approval.measures", { keywords: shown.keywords.join(", "), pins: shown.pins, business: shown.business })}</p>
      {often ? <p className="oml-s">{often}</p> : null}
    </>
  );
}

function Item({ request, words }: { request: WaitingRequest; words: Words }) {
  const { shown } = request;
  const cost = costOf(shown, words.t);
  return (
    <li className="ma-item">
      <label>
        <input type="checkbox" name="ids" value={request.id} defaultChecked={!request.earlier} />
        <span className="oml-h3">{titleOf(shown, words.t)}</span>
      </label>
      <div className="ma-item-facts">
        {request.earlier ? <p className="oml-s">{words.t("approval.earlier")}</p> : null}
        <Facts shown={shown} {...words} />
        {cost ? <p className="ma-cost">{cost}</p> : null}
      </div>
    </li>
  );
}

function totalOf(requests: WaitingRequest[]): number {
  return requests.reduce((sum, { shown }) => sum + creditsNow(shown), 0);
}

function Waiting({ id, agentName, requests, balance, words }: { id: string; agentName: string; requests: WaitingRequest[]; balance: number; words: Words }) {
  const { t } = words;
  const total = totalOf(requests);
  return (
    <form className="oml-card" aria-labelledby="ma-title">
      <input type="hidden" name="id" value={id} />
      <div className="oml-col ma-head">
        <h1 className="oml-h1 ma-title" id="ma-title">
          {t("approval.title", { client: agentName })}
        </h1>
        <p className="oml-p">{t("approval.lede")}</p>
      </div>
      <ul className="ma-items">
        {requests.map((request) => (
          <Item key={request.id} request={request} words={words} />
        ))}
      </ul>
      {total ? <p className="oml-p">{t("approval.total", { credits: total, balance })}</p> : null}
      <div className="ma-actions">
        <PendingButton className="oml-btn" formAction={approveRequests}>
          {t("approval.approve", { count: requests.length })}
        </PendingButton>
        <PendingButton className="oml-btn2" formAction={declineRequests}>
          {t("approval.decline")}
        </PendingButton>
      </div>
    </form>
  );
}

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export async function ApprovalScreen({ search }: { search: Search }) {
  const { t, frame } = await oauthTexts();
  const id = one(search.id).slice(0, 64);
  const person = await signedInPerson();
  if (!person) redirect(`${SIGN_IN_HANDOFF_PATH}?${new URLSearchParams({ next: `${APPROVAL_PATH}?${new URLSearchParams({ id })}`, to: "login" })}`);
  const message = (state: string) => (
    <OAuthFrame texts={frame}>
      <OAuthMessage title={t(`approval.${state}.title`)} lede={t(`approval.${state}.lede`)}>
        {state === "approved" ? (
          <a className="oml-s" href={`${CONNECTED_AGENTS_PATH}?tab=api#ma-limit`}>
            {t("approval.limitLink")}
          </a>
        ) : null}
      </OAuthMessage>
    </OAuthFrame>
  );
  if (!person.mayConnect) return message("role");
  const done = one(search.done);
  if (done === "approved" || done === "declined" || done === "none") return message(done);
  const waiting = await waitingWith(person.accountId, id);
  if ("state" in waiting) return message(waiting.state);
  const [balance, locale] = await Promise.all([readBalance(person.accountId), getLocale()]);
  return (
    <OAuthFrame texts={frame}>
      <Waiting id={id} agentName={waiting.agentName} requests={waiting.requests} balance={balance} words={{ t, locale }} />
    </OAuthFrame>
  );
}
