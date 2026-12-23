import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import { connectProfile } from "@/features/gbp/record";
import { saveTypedProfile } from "@/features/gbp/typed-profile";
import { createKeywordList, updateKeywordList } from "@/features/keyword-lists/store";
import { copyOffers } from "@/features/offers/store";
import { db } from "@/platform/db/db";

import { PLAN_TOOLS, type PlanTool } from "./plan";
import { isShop, NO_ANSWERS, nextStep, prospecting, readKeywords, readStep, settle, type AnswerError, type Answers, type Progress, type QuizStep } from "./quiz";

export type BusinessSummary = { id: string; name: string; city: string | null; address: string | null; site: string | null; found: boolean };

export type Onboarding = {
  answers: Answers;
  progress: Progress;
  started: boolean;
  dismissed: boolean;
  business: BusinessSummary | null;
  listId: string | null;
  doneTools: PlanTool[];
};

type Row = NonNullable<Awaited<ReturnType<typeof readRow>>>;

const readRow = (accountId: string) => db.onboardingAnswers.findUnique({ where: { accountId } });

function storedStrings(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function storedAnswers(row: Row | null): Answers {
  if (!row) return NO_ANSWERS;
  const answers = {
    audience: row.audience,
    businessType: row.businessType,
    keywords: readKeywords(storedStrings(row.keywordsJson)),
    goal: row.goal,
    businessName: row.businessName ?? "",
    city: row.city ?? "",
    site: row.site ?? "",
    mapsLink: row.mapsLink ?? "",
    storefront: row.storefront,
  } as Answers;
  return settle(answers, answers);
}

const isTool = (tool: string): tool is PlanTool => tool in PLAN_TOOLS;

export async function readOnboarding(accountId: string): Promise<Onboarding> {
  const [row, profiles] = await Promise.all([
    readRow(accountId),
    db.googleProfile.findMany({
      where: { accountId, active: true },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true, name: true, city: true, address: true, site: true, source: true },
    }),
  ]);
  const own = row?.profileId ? profiles.find((profile) => profile.id === row.profileId) : undefined;
  const shown = own ?? profiles[0];
  const lists = row?.keywordListId ? await db.keywordList.count({ where: { id: row.keywordListId, accountId } }) : 0;
  return {
    answers: storedAnswers(row),
    progress: { step: row?.step ?? "who", completed: Boolean(row?.completedAt), ownsBusiness: Boolean(own), hasBusiness: profiles.length > 0 },
    started: Boolean(row),
    dismissed: Boolean(row?.dismissedAt),
    business: shown ? { id: shown.id, name: shown.name, city: shown.city, address: shown.address, site: shown.site, found: shown.source !== "manual" } : null,
    listId: lists ? (row?.keywordListId ?? null) : null,
    doneTools: storedStrings(row?.doneToolsJson ?? "[]").filter(isTool),
  };
}

const columns = (answers: Answers) => ({
  audience: answers.audience,
  businessType: answers.businessType,
  keywordsJson: JSON.stringify(answers.keywords),
  goal: answers.goal,
  businessName: answers.businessName || null,
  city: answers.city || null,
  site: answers.site || null,
  mapsLink: answers.mapsLink || null,
  storefront: answers.storefront,
});

const typedOnly = (answers: Answers) => isShop(answers) && !answers.storefront;

function sameBusiness(before: Answers, after: Answers): boolean {
  return typedOnly(before) === typedOnly(after) && (["businessName", "city", "site", "mapsLink"] as const).every((field) => before[field] === after[field]);
}

async function replaceBusiness(accountId: string, profileId: string, by: string): Promise<void> {
  if (profileId === by) return;
  await copyOffers(accountId, profileId, by);
  const where = { accountId, profileId };
  const reads = await Promise.all([
    db.gridReading.count({ where }),
    db.healthReading.count({ where }),
    db.competitorReading.count({ where }),
    db.organicRank.count({ where }),
    db.aiOverviewCheck.count({ where }),
    db.siteAudit.count({ where }),
    db.profileEdit.count({ where }),
    db.googleProfile.count({ where: { id: profileId, accountId, googleLocation: { not: null } } }),
  ]);
  if (reads.every((count) => count === 0)) await db.googleProfile.updateMany({ where: { id: profileId, accountId }, data: { active: false, favorite: false } });
}

type Connected = { ok: true; profileId: string; answers: Answers } | { ok: false; error: AnswerError };

async function saveBusiness(accountId: string, before: Onboarding, answers: Answers): Promise<Connected> {
  const current = before.progress.ownsBusiness ? before.business : null;
  if (current && sameBusiness(before.answers, answers) && (current.found || typedOnly(answers))) return { ok: true, profileId: current.id, answers };
  const main = await mainBusinessId(accountId);
  const options = { makeMain: main === null || main === current?.id };
  if (typedOnly(answers)) {
    const profileId = await saveTypedProfile(accountId, { name: answers.businessName, city: answers.city, site: answers.site || null }, current?.id ?? null, options);
    if (current) await replaceBusiness(accountId, current.id, profileId);
    return { ok: true, profileId, answers };
  }
  const connected = await connectProfile(accountId, { nome: answers.businessName, cidade: answers.city, link: answers.mapsLink }, options);
  if (!connected.ok) return { ok: false, error: connected.codigo === "saldo" ? "balance" : connected.codigo === "link" ? "link" : "name" };
  const { profile } = connected;
  if (answers.site && !profile.site) await db.googleProfile.updateMany({ where: { id: profile.id, accountId }, data: { site: answers.site } });
  if (current) await replaceBusiness(accountId, current.id, profile.id);
  return { ok: true, profileId: profile.id, answers: { ...answers, businessName: answers.businessName || profile.nome, city: answers.city || (profile.cidade ?? "") } };
}

async function saveList(accountId: string, before: Onboarding, answers: Answers, profileId: string | null, name: string): Promise<string | null> {
  if (prospecting(answers)) return before.listId;
  const items = answers.keywords.map((keyword) => ({ keyword, volume: null, cpc: null }));
  if (before.listId) {
    const stale = before.answers.keywords.filter((keyword) => !answers.keywords.includes(keyword));
    const updated = await updateKeywordList(accountId, before.listId, profileId, { profileId, add: items, remove: stale });
    if (updated.ok) return before.listId;
  }
  if (!items.length) return null;
  const created = await createKeywordList(accountId, profileId, { name, profileId, items });
  return created.ok ? created.list.id : null;
}

export type StepOutcome = { ok: true; next: QuizStep | "plan" } | { ok: false; error: AnswerError };

async function advance(accountId: string, step: QuizStep, before: Onboarding, answers: Answers, profileId: string | null, listName: string): Promise<StepOutcome> {
  const progress = profileId ? { ...before.progress, ownsBusiness: true, hasBusiness: true } : before.progress;
  const next = nextStep(step, answers, progress);
  const business = profileId ?? before.business?.id ?? null;
  const { completed } = before.progress;
  const data = {
    ...columns(answers),
    ...(profileId ? { profileId } : {}),
    ...(completed || next === "plan" ? { keywordListId: await saveList(accountId, before, answers, business, listName) } : {}),
    ...(!completed && next === "plan" ? { completedAt: new Date() } : {}),
    step: next === "plan" ? step : next,
  };
  await db.onboardingAnswers.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
  return { ok: true, next };
}

export async function saveStep(accountId: string, step: QuizStep, input: unknown, listName: string): Promise<StepOutcome> {
  const before = await readOnboarding(accountId);
  const read = readStep(step, before.answers, input);
  if (!read.ok) return read;
  if (step !== "company") return advance(accountId, step, before, read.answers, null, listName);
  const saved = await saveBusiness(accountId, before, read.answers);
  return saved.ok ? advance(accountId, step, before, saved.answers, saved.profileId, listName) : saved;
}

export async function skipStep(accountId: string, step: QuizStep, listName: string): Promise<StepOutcome> {
  const before = await readOnboarding(accountId);
  return advance(accountId, step, before, before.answers, null, listName);
}

export async function saveAnswers(accountId: string, sent: Partial<Record<QuizStep, unknown>>, listName: string): Promise<{ ok: true } | { ok: false; step: QuizStep }> {
  const before = await readOnboarding(accountId);
  let answers = before.answers;
  for (const step of ["who", "goal", "type", "offer", "city"] as const) {
    if (!(step in sent)) continue;
    const read = readStep(step, answers, sent[step]);
    if (!read.ok) return { ok: false, step };
    answers = read.answers;
  }
  const { completed } = before.progress;
  const data = {
    ...columns(answers),
    keywordListId: await saveList(accountId, before, answers, before.business?.id ?? null, listName),
    ...(completed ? {} : { completedAt: new Date() }),
  };
  await db.onboardingAnswers.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
  return { ok: true };
}

export async function markToolDone(accountId: string, tool: string): Promise<void> {
  const row = await readRow(accountId);
  if (!row || !isTool(tool)) return;
  await db.onboardingAnswers.update({ where: { accountId }, data: { doneToolsJson: JSON.stringify([...new Set([...storedStrings(row.doneToolsJson), tool])]) } });
}

export async function dismissPlan(accountId: string): Promise<void> {
  await db.onboardingAnswers.updateMany({ where: { accountId }, data: { dismissedAt: new Date() } });
}

async function offersSaved(accountId: string, kind: "products" | "services"): Promise<boolean> {
  const select = { products: true, services: true } as const;
  const [perBusiness, account] = await Promise.all([db.businessOffers.findMany({ where: { accountId }, select }), db.offerList.findUnique({ where: { accountId }, select })]);
  return (perBusiness.length ? perBusiness : [account]).some((row) => Array.isArray(row?.[kind]) && row[kind].length > 0);
}

export async function toolUsed(accountId: string, tool: PlanTool, ownDomain: string | null): Promise<boolean> {
  const where = { accountId };
  const some = async (count: Promise<number>) => (await count) > 0;
  if (tool === "grid") return some(db.gridReading.count({ where }));
  if (tool === "health") return some(db.healthReading.count({ where }));
  if (tool === "competitors") return some(db.competitorReading.count({ where }));
  if (tool === "leads") return some(db.leadSearch.count({ where }));
  if (tool === "preAnalysis") return some(db.preAnalysisSnapshot.count({ where }));
  if (tool === "proposals") return some(db.proposal.count({ where }));
  if (tool === "rankings") return some(db.organicRank.count({ where }));
  if (tool === "siteAudit") return some(db.siteAudit.count({ where }));
  if (tool === "ai") return some(db.aiOverviewCheck.count({ where }));
  if (tool === "posts") return some(db.scheduledPost.count({ where }));
  if (tool === "services" || tool === "products") return offersSaved(accountId, tool);
  if (tool === "rivalSite") return some(db.domainAnalysis.count({ where: ownDomain ? { accountId, domain: { not: ownDomain } } : where }));
  if (tool === "ownSite") return ownDomain ? some(db.domainAnalysis.count({ where: { accountId, domain: ownDomain } })) : false;
  return false;
}
