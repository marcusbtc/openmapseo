import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Logo } from "@/ui/app/logo";
import { ProfileFormFields } from "@/features/profile/form";
import { profileFormTexts } from "@/features/profile/form-copy";
import type { Translate } from "@/features/health/types";
import { userIsAdmin } from "@/features/admin/admin-access";
import { } from "@/platform/config";
import { SETUP_STEPS, type SetupStepId } from "@/features/onboarding/steps";
import { db } from "@/platform/db/db";
import { requireUser } from "@/platform/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("metaTitle") };
}

type StepId = SetupStepId;

export default async function Step({ params }: { params: Promise<{ step: string }> }) {
  const u = await requireUser();
  const { step } = await params;
  const admin = await userIsAdmin();
  const STEPS = SETUP_STEPS;
  const i = STEPS.findIndex((x) => x.id === step);
  if (i < 0) {
    if (step === "buffer") redirect("/setup/ready");
    if (step === "ai") redirect("/setup/business");
    notFound();
  }
  const current = STEPS[i];
  const next = STEPS[i + 1] ? `/setup/${STEPS[i + 1].id}` : "/app";

  const [profile, account] = await Promise.all([
    db.googleProfile.findFirst({ where: { accountId: u.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { name: true } }),
    db.account.findUnique({ where: { id: u.accountId }, select: { name: true } }),
  ]);
  const hasProfile = !!profile;
  const done: Record<StepId, boolean> = { business: hasProfile, ready: false };

  const t = await getTranslations("onboarding");

  return (
    <div className="oml-page oml-settings ob-screen">
      <header className="ob-top">
        <Logo size={28} color="var(--color-ghost)" />
        <Link href="/app" className="oml-btn3">
          {t("finishLater")}
        </Link>
      </header>
      <main className="ob-body">
        <ol className="ob-steps" aria-label={t("steps")}>
          <li className="ob-step-done">
            <span aria-hidden="true">✓</span>
            {t("account")}
          </li>
          {STEPS.map((x, j) => (
            <li key={x.id}>
              <Link href={`/setup/${x.id}`} aria-current={j === i ? "step" : undefined} data-done={done[x.id] ? "true" : undefined}>
                {done[x.id] ? <span aria-hidden="true">✓</span> : <span className="ob-num oml-mono">{j + 2}</span>}
                {t(`step_${x.id}`)}
              </Link>
            </li>
          ))}
        </ol>

        {step === "business" ? <BusinessStep initialName={account?.name ?? ""} currentProfile={profile?.name ?? null} /> : null}
        {step === "ready" ? <ReadyStep feito={done} /> : null}

        {step !== "ready" ? (
          <div className="ob-footer">
            <Link href={next} className={done[current.id] ? "oml-btn" : "oml-btn2"}>
              {done[current.id] ? t("continue") : t("skip")} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </main>
    </div>
  );
}

function Header({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <div className="ob-head">
      <div className="oml-col ob-head-text">
        <h1 className="oml-h1">{titulo}</h1>
        <p className="oml-p ob-lede">{sub}</p>
      </div>
    </div>
  );
}

async function BusinessStep({ initialName, currentProfile }: { initialName: string; currentProfile: string | null }) {
  const t = await getTranslations("onboarding");
  const tProfile = (await getTranslations("app.profile")) as unknown as Translate;
  return (
    <>
      <Header titulo={t("businessTitle")} sub={t("businessSub")} />
      {currentProfile === null ? (
        <ProfileFormFields initialName={initialName} t={profileFormTexts(tProfile, false)} />
      ) : (
        <div className="oml-card oml-li">
          <span className="oml-tag oml-ok">{t("on")}</span>
          <p className="oml-p">{t("businessDone", { name: currentProfile })}</p>
          <Link href="/app/profile" className="oml-btn3">
            {t("businessManage")}
          </Link>
        </div>
      )}
    </>
  );
}

async function ReadyStep({ feito }: { feito: Record<StepId, boolean> }) {
  const t = await getTranslations("onboarding");
  const all: Array<{ id: StepId; nome: string; falta: string }> = [
    { id: "business", nome: t("itemBusiness"), falta: t("missBusiness") },
  ];
  return (
    <>
      <Header titulo={t("readyTitle")} sub={t("readySub")} />
      <ul className="oml-card ob-summary">
        {all.map((x) => (
          <li key={x.id} className="oml-li">
            <span className={`oml-tag ${feito[x.id] ? "oml-ok" : "oml-warn"}`}>{feito[x.id] ? t("on") : t("later")}</span>
            <strong className="ob-summary-name">{x.nome}</strong>
            {!feito[x.id] ? (
              <>
                <span className="oml-s ob-summary-missing">{x.falta}</span>
                <Link href={`/setup/${x.id}`}>{t("connectNow")}</Link>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="oml-row">
        <Link href="/app" className="oml-btn">
          {t("open")} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
