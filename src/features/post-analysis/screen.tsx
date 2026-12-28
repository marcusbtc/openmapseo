import { ArrowLeft } from "lucide-react";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { PageQuery } from "@/ui/app/business-address";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { EnginePanel } from "@/features/engines/engine-panel";
import { panelTexts } from "@/features/engines/panel-texts";
import { engineCost, targetKey, targetMatches } from "@/features/engines/prices";
import { SavedAt } from "@/features/engines/saved-at";
import { readBalance } from "@/features/gbp/balance";
import { screenTarget } from "@/features/extension/business-target";
import { targetParams, type Target } from "@/features/extension/target";
import { EditorGoogle } from "@/features/posts/google-post/google-editor";
import type { EditorTexts } from "@/features/posts/google-post/use-google-post-editor";
import { requireUser } from "@/platform/auth/session";
import { hasPermission } from "@/features/team/scope";
import { dateFormatter } from "@/platform/i18n/dates";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";

import { NextSteps } from "./next-steps";
import { PostTiles } from "./post-tiles";
import { PulseHero, UnreadHero } from "./pulse-hero";
import { stepsOf } from "./pulse";
import { googleView, nextScheduledPost, rivalRows, savedReading, type GoogleView, type SavedReading } from "./reading";
import { RivalsCard } from "./rivals-card";
import { dayFormatter, POSTS_ANCHOR, savedTile, type PostTexts } from "./texts";

import "@/features/engines/engine.css";
import "@/features/posts/posts.css";
import "./post-analysis.css";

const ENGINE = "postagens";
const CONNECT = "/api/app/connect/google-empresa";

async function editorTexts(): Promise<EditorTexts> {
  const messages = (await getMessages()) as unknown as { app: { postagensGoogle: EditorTexts } };
  return messages.app.postagensGoogle;
}

async function RunReading({ accountId, target, running }: { accountId: string; target: Target; running: string | null }) {
  const cost = engineCost(ENGINE, target);
  const balance = await readBalance(accountId);
  return <EnginePanel engine={ENGINE} key={targetKey(ENGINE, target)} params={targetParams(target)} cost={cost} balance={balance} running={running} texts={await panelTexts(cost, balance)} />;
}

async function SavedSource({ reading }: { reading: SavedReading }) {
  const t = await getTranslations("app.motores");
  return <SavedAt model={t.raw("saved") as string} createdAt={reading.readAt.toISOString()} until={reading.freeUntil.toISOString()} />;
}

function PostsTitle({ t }: { t: PostTexts }) {
  return (
    <h2 className="oml-h2" id="pa-posts-title">
      {t("postsTitle")}
    </h2>
  );
}

function PostsCard({ children }: { children: ReactNode }) {
  return (
    <section className="oml-card" id={POSTS_ANCHOR} aria-labelledby="pa-posts-title">
      {children}
    </section>
  );
}

function SavedPosts({ reading, t }: { reading: SavedReading; t: PostTexts }) {
  if (!reading.posts.length) return null;
  return (
    <PostsCard>
      <PostsTitle t={t} />
      <PostTiles posts={reading.posts.map(savedTile)} />
    </PostsCard>
  );
}

async function GoogleProblem({ google }: { google: GoogleView }) {
  if (google.kind !== "problem") return null;
  const texts = await editorTexts();
  const { state } = google;
  const problem = state.type === "erro" ? (texts.errors[state.code] ?? texts.errors.indisponivel) : texts.dropped;
  return (
    <div className="oml-notice" data-tone="warn" data-editor-google={state.type}>
      <OpenOnly
        to={CONNECT}
        instead={
          <p>
            {problem} <AskManager />
          </p>
        }
      >
        <p>{problem}</p>
        <a className="oml-btn2 oml-sm" href={state.oauth ? CONNECT : "/app/connections"} data-connect-google="">
          {state.oauth ? texts.connect : texts.openConnections}
        </a>
      </OpenOnly>
    </div>
  );
}

function ConnectHint({ t }: { t: PostTexts }) {
  return (
    <OpenOnly to="/app/connections">
      <p className="pa-quiet">
        {t("connectHint")} <Link href="/app/connections">{t("connectAction")}</Link>
      </p>
    </OpenOnly>
  );
}

export async function PostAnalysisScreen({ query, business }: { query: PageQuery; business: ScopedBusiness }) {
  const [user, t, locale, mayConnect] = await Promise.all([requireUser(), getTranslations("app.postAnalysis"), getLocale(), hasPermission("gerirConta")]);
  const { accountId } = user;
  const [{ target, own }, { target: ownTarget }] = await Promise.all([screenTarget(query, business.id), screenTarget({}, business.id)]);
  const otherAsked = target !== null && !own;
  const other = otherAsked && targetMatches(ENGINE, target) ? target : null;
  const [google, ownSaved, otherSaved, rivals, scheduled] = await Promise.all([
    googleView(accountId, locale, business),
    savedReading(accountId, ownTarget),
    savedReading(accountId, other),
    rivalRows(accountId, business.id),
    nextScheduledPost(accountId, business.id),
  ]);
  const live = google.kind === "live" ? google.reading : null;
  const mine = live ?? ownSaved.reading;
  const invalidLink = other === null && (otherAsked || Boolean(query.link));
  const rivalsCard = (
    <RivalsCard
      own={mine ? { name: business.name, recent: mine.pulse.recent, last: mine.pulse.last } : null}
      rivals={rivals}
      current={other ? targetKey(ENGINE, other) : null}
      businessId={business.id}
      invalidLink={invalidLink}
      day={dayFormatter(locale, { day: "numeric", month: "short" })}
      t={t}
    />
  );

  if (other) {
    const { reading, running } = otherSaved;
    const name = other.name ?? reading?.name ?? t("otherBusiness");
    return (
      <>
        <Link className="pa-link pa-back" href="/app/posts/analyze">
          <ArrowLeft size={16} aria-hidden="true" />
          {t("backTo", { name: business.name })}
        </Link>
        {reading ? (
          <PulseHero name={name} pulse={reading.pulse} total={reading.total} nextScheduled={null} locale={locale} t={t} source={<SavedSource reading={reading} />} />
        ) : (
          <UnreadHero name={name} title={t("rivalUnreadTitle")} text={t("rivalUnreadText")} stripTitle={t("ghostTitle")} stripText={t("ghostText")}>
            <RunReading accountId={accountId} target={other} running={running} />
          </UnreadHero>
        )}
        {rivalsCard}
        {reading ? <SavedPosts reading={reading} t={t} /> : null}
      </>
    );
  }

  if (!mine) {
    return (
      <>
        <GoogleProblem google={google} />
        <UnreadHero name={business.name} title={t("unreadTitle")} text={t(targetMatches(ENGINE, ownTarget) ? "unreadText" : "noPlaceText")} stripTitle={t("ghostTitle")} stripText={t("ghostText")}>
          {targetMatches(ENGINE, ownTarget) ? (
            <>
              <RunReading accountId={accountId} target={ownTarget} running={ownSaved.running} />
              {google.kind === "unlinked" ? <ConnectHint t={t} /> : null}
            </>
          ) : (
            <OpenOnly to="/app/connections" instead={<AskManager className="pa-quiet" />}>
              <Link className="oml-btn" href="/app/connections">
                {t("connectAction")}
              </Link>
            </OpenOnly>
          )}
        </UnreadHero>
        {rivalsCard}
      </>
    );
  }

  const rejected = live?.rejected ?? 0;
  const steps = stepsOf(mine.pulse, { rejected, nextScheduled: scheduled, linked: google.kind !== "unlinked" || !mayConnect });
  return (
    <>
      <GoogleProblem google={google} />
      <PulseHero
        name={business.name}
        pulse={mine.pulse}
        total={mine.total}
        nextScheduled={scheduled ? dateFormatter(locale, { day: "numeric", month: "short" }).format(scheduled) : null}
        locale={locale}
        t={t}
        source={live || !ownSaved.reading ? <p className="pa-quiet">{t("live")}</p> : <SavedSource reading={ownSaved.reading} />}
      />
      <div className="pa-pair">
        <NextSteps steps={steps} pulse={mine.pulse} rejected={rejected} t={t} />
        {rivalsCard}
      </div>
      {live ? (
        <PostsCard>
          <EditorGoogle title={<PostsTitle t={t} />} profileId={business.id} posts={live.posts} texts={await editorTexts()} />
        </PostsCard>
      ) : ownSaved.reading ? (
        <SavedPosts reading={ownSaved.reading} t={t} />
      ) : null}
    </>
  );
}
