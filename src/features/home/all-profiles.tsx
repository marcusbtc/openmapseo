import { Activity, Plus, Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { reconnectHref } from "@/features/businesses/google-accounts-section";
import { PinPreview } from "@/features/clients/pin-preview";
import { spendsCredits } from "@/features/gbp/balance";
import { hasPermission } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";

import { readProfilesOverview } from "./all-profiles-data";
import type { CardStep, ProfileCardData } from "./all-profiles-model";
import { readHome } from "./data";
import { HeroAction } from "./hero-action";
import { FIXES } from "./next-steps";
import { OpenProfile } from "./open-profile";

async function cardTexts() {
  const [home, dashboard, clients, locale, canWrite] = await Promise.all([getTranslations("app.home"), getTranslations("app.dashboard"), getTranslations("app.clients"), getLocale(), hasPermission("escrever")]);
  return { home, dashboard, clients, locale, canWrite };
}

type Texts = Awaited<ReturnType<typeof cardTexts>>;

function stepText(step: CardStep | null, { home, dashboard }: Texts): { title: string; action: string; href: string } {
  if (!step) return { title: home("nothingWaiting"), action: home("open"), href: "/app" };
  if (step.kind === "reviews") return { title: dashboard("stepReviews", { n: step.count }), action: dashboard("stepReviewsAction"), href: "/app/reviews" };
  if (step.kind === "map") return { title: dashboard("startRead"), action: home("open"), href: "/app" };
  if (step.kind === "health") return { title: home("waitRead"), action: home("readNow"), href: "/app/health" };
  const { text, action, href } = FIXES[step.item];
  return { title: dashboard(`fix.${text}`), action: dashboard(`fixAction.${action}`), href };
}

function ProfileCard({ card: { profile, map, step, needsYou }, main, texts }: { card: ProfileCardData; main: boolean; texts: Texts }) {
  const { home, dashboard, clients, locale, canWrite } = texts;
  const rating = profile.rating ? profile.rating.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : null;
  const { title, action: write, href } = stepText(step, texts);
  const action = canWrite || !step ? write : dashboard("stepSee");
  return (
    <li className="oml-card oml-flush cl-card" data-home="profile">
      <OpenProfile profileId={profile.id} href="/app" className="ap-open">
        <span className="cl-map ap-map">
          {map ? (
            <span className="cl-map-text">
              <strong>{map.readings[0].top3Percent}%</strong>
              <span>{clients("mapSentence")}</span>
              <span className="cl-map-keyword">{map.keyword}</span>
            </span>
          ) : (
            <span className="cl-map-none">{clients("mapNone")}</span>
          )}
          <PinPreview pins={map?.readings[0].pins ?? null} />
        </span>
        <span className="ap-title">
          <span className="cl-name">
            <strong className="ap-name">{profile.name}</strong>
            {needsYou ? (
              <span className="oml-chip cl-chip" data-tone="warn">
                {home("needsYou")}
              </span>
            ) : null}
          </span>
          {profile.city ? <span className="oml-s">{profile.city}</span> : null}
        </span>
      </OpenProfile>
      <div className="cl-body ap-body">
        <ul className="cl-scores">
          <li>
            <Star size={16} aria-hidden="true" />
            {rating ? clients("ratingOf", { rating, n: profile.reviewCount ?? 0 }) : clients("noRating")}
          </li>
          <li>
            <Activity size={16} aria-hidden="true" />
            {profile.health ? clients("healthOf", { n: profile.health.score }) : clients("noHealth")}
          </li>
        </ul>
        <div className="ap-step">
          <span className={step ? "ap-step-text" : "oml-s"}>{title}</span>
          <OpenProfile profileId={profile.id} href={href} className={main && step ? "oml-btn" : "oml-btn2"} label={`${action}: ${title}, ${profile.name}`}>
            {action}
          </OpenProfile>
        </div>
      </div>
    </li>
  );
}

function AccountNotice({ connected, balance, home }: { connected: boolean; balance: number; home: Texts["home"] }) {
  const missing = !connected
    ? { title: home("focusConnect"), body: home("focusConnectBody"), action: home("actConnect"), href: reconnectHref() }
    : spendsCredits() && balance <= 0
      ? { title: home("focusCredits"), body: home("focusCreditsBody"), action: home("actCredits"), href: PURCHASE_PATH }
      : null;
  if (!missing) return null;
  return (
    <section className="oml-tile oml-action-bar" data-home="account">
      <p className="ap-account-text">
        <strong>{missing.title}</strong>
        <span className="oml-s">{missing.body}</span>
      </p>
      <OpenOnly to={missing.href} instead={<AskManager className="oml-s" />}>
        <HeroAction href={missing.href} secondary>
          {missing.action}
        </HeroAction>
      </OpenOnly>
    </section>
  );
}

export async function AllProfiles({ accountId, greeting, viewSwitch }: { accountId: string; greeting: string; viewSwitch: ReactNode }) {
  const [texts, data, managesAccount] = await Promise.all([cardTexts(), readHome(accountId), hasPermission("gerirConta")]);
  const { home } = texts;
  const { cards, total, needing, unread, first } = await readProfilesOverview(accountId, data.profiles);
  const lede = needing ? home("ledeNeeds", { n: needing, total, name: first ?? "" }) : unread ? home("ledeUnread", { n: unread }) : home("ledeClear");
  return (
    <div className="oml-page in-home">
      <PageHeader title={greeting} lede={lede}>
        {viewSwitch}
        {managesAccount ? (
          <Link className="oml-btn2" href="/app/connections/businesses">
            <Plus size={16} aria-hidden="true" />
            {home("connect")}
          </Link>
        ) : null}
      </PageHeader>
      <AccountNotice connected={data.googleConnected} balance={data.balance} home={home} />
      <ul className="cl-cards" aria-label={home("profilesTitle")}>
        {cards.map((card, index) => (
          <ProfileCard key={card.profile.id} card={card} main={index === 0} texts={texts} />
        ))}
      </ul>
      {total > cards.length ? (
        <p className="oml-s ap-more">
          {home("profilesShown", { shown: cards.length, total })}
          <Link className="oml-btn2" href="/app/locations">
            {home("seeLocations")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
