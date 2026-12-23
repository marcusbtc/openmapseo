import "server-only";

import { z } from "zod";

import { CAMPAIGN_FREQUENCIES, KEYWORDS_MAX, readCampaignInput, readSchedule, readShape, WEEKDAYS, type CampaignInputError } from "@/features/campaigns/model";
import { liveDeps, runCampaigns, queueCampaignNow } from "@/features/campaigns/scheduler";
import { createCampaign, deleteCampaign, listCampaigns, readCampaign, setCampaignActive, slotRuns, updateCampaign, type CampaignView } from "@/features/campaigns/store";
import { regularPrice } from "@/features/gbp/prices";
import { readCenterInput } from "@/features/grid/grid-center";
import { GRID_LEVELS, LATTICE_REACH, LEVEL_PRICE_ITEM, levelRate, PIN_LIMIT, SPACING_METERS, spacingKm, type GridLevel } from "@/features/grid/model";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE } from "@/features/account-api/price-text";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { accountProfile, fail, gridCenterInput, idempotencyKey, isoDate, profileId } from "@/features/account-api/shared";

const RUN_NOW_BUDGET_MS = 45_000;

const INPUT_ERRORS: Record<CampaignInputError, string> = {
  keywords: `keywords: send 1 to ${KEYWORDS_MAX} keywords.`,
  too_many_keywords: `keywords: at most ${KEYWORDS_MAX} keywords.`,
  shape: "size or pins: not a valid grid shape.",
  level: "level is not supported.",
  frequency: "frequency is not supported.",
  weekday: "weekday is not a day of the week.",
  hour: "hour must be 0 to 23.",
  time_zone: "time_zone is not a known IANA time zone, for example America/Sao_Paulo.",
  language: "language must be a two-letter code.",
  center: "center needs a latitude from -90 to 90 and a longitude from -180 to 180.",
};

function invalid(code: CampaignInputError): never {
  throw new AccountApiError(400, "invalid_params", INPUT_ERRORS[code]);
}

const gridPins = z
  .array(z.tuple([z.number().int().min(-LATTICE_REACH).max(LATTICE_REACH), z.number().int().min(-LATTICE_REACH).max(LATTICE_REACH)]))
  .min(1)
  .max(PIN_LIMIT)
  .describe(`Pins to measure, as [row, col] offsets from the business, each from -${LATTICE_REACH} to ${LATTICE_REACH}. Must include [0, 0]. Leave it out for the full size x size square.`);

const keywordList = z.array(z.string().min(1).max(80)).min(1).max(KEYWORDS_MAX).describe(`1 to ${KEYWORDS_MAX} keywords. Each run makes one rank grid per keyword.`);

const lastRun = z
  .object({
    at: isoDate.nullable().describe("When the last grid of that run finished."),
    status: z.enum(["running", "ok", "partial", "balance", "failed"]).describe("ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued."),
    grids: z.number(),
    done: z.number(),
    credits: z.number().describe("Credits charged by that run."),
    average: z.number().nullable().describe("Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21."),
    top3Percent: z.number().nullable().describe("Share of the pins in the top 3, 0 to 100."),
    depth: z.number().nullable().describe("Ranks searched at each pin: 20 at standard and premium, 100 at ultra."),
    arp: z.number().nullable().describe("ARP over every grid of the run: the average rank at the pins where the business ranks within depth."),
    atrp: z.number().nullable().describe("ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1."),
    solv: z.number().nullable().describe("SoLV over every grid of the run: the share of pins in the top 3, 0 to 100."),
  })
  .nullable()
  .describe("null before the first run.");

const campaign = z.object({
  id: z.string(),
  profile: z.object({ id: z.string(), name: z.string() }),
  keywords: z.array(z.string()),
  size: z.number().describe("Pins per side of the square that holds the pins."),
  pins: z.array(z.tuple([z.number(), z.number()])).nullable().describe("Custom pins as [row, col] offsets. null for the full square."),
  spacingKm: z.number(),
  center: z.object({ latitude: z.number(), longitude: z.number() }).nullable().describe("Centre the pins are laid out around. null to centre every grid on the business."),
  level: z.enum(GRID_LEVELS),
  frequency: z.enum(CAMPAIGN_FREQUENCIES),
  weekday: z.enum(WEEKDAYS),
  hour: z.number().describe("Hour of the day, 0 to 23, in time_zone."),
  timeZone: z.string(),
  active: z.boolean().describe("false while paused."),
  nextAt: isoDate.describe("When the next run is due."),
  creditsPerRun: z.number().describe("Sum over the keywords of the grid price for this shape and level, with any running discount."),
  creditsPerMonth: z.number().describe("Estimated credits a month at this frequency."),
  lastRun,
});

function view(c: CampaignView) {
  const s = c.summary;
  const lastStatus = c.status === "waiting" ? null : c.status;
  return {
    id: c.id,
    profile: { id: c.profileId, name: c.profileName },
    keywords: c.keywords,
    size: c.shape.size,
    pins: c.shape.pins?.map(([row, col]): [number, number] => [row, col]) ?? null,
    spacingKm: spacingKm(c.shape.spacing),
    center: c.center,
    level: c.shape.level,
    frequency: c.schedule.frequency,
    weekday: WEEKDAYS[c.schedule.weekday]!,
    hour: c.schedule.hour,
    timeZone: c.schedule.timeZone,
    active: c.active,
    nextAt: c.nextAt.toISOString(),
    creditsPerRun: c.cost.perRun,
    creditsPerMonth: c.cost.perMonth,
    lastRun: lastStatus ? { at: c.lastAt?.toISOString() ?? null, status: lastStatus, grids: s?.grids ?? 0, done: s?.done ?? 0, credits: s?.credits ?? 0, average: s?.average ?? null, top3Percent: s?.top3Percent ?? null, depth: s?.depth ?? null, arp: s?.arp ?? null, atrp: s?.atrp ?? null, solv: s?.solv ?? null } : null,
  };
}

const gridPrice = (level: GridLevel, pins: number) => regularPrice(LEVEL_PRICE_ITEM[level], pins);
const standard = levelRate("standard");

const PRICES = `Each run makes and charges one rank grid per keyword: standard costs ${standard.credits} credit for every ${standard.points} pins, rounded up once per grid (7 x 7 is ${gridPrice("standard", 49)}), premium ${gridPrice("premium", 1)} and ultra ${gridPrice("ultra", 1)} credits per pin. ${PRICE_NOTE} creditsPerRun is the sum for all keywords.`;

const shapeFields = {
  size: z.coerce.number().int().min(3).max(15).optional().describe("Pins per side, 3 to 15. Defaults to 7."),
  pins: gridPins.optional(),
  spacing_km: z.literal(SPACING_METERS.map((meters) => meters / 1000)).optional().describe("Distance between neighbouring pins in km: 0.5, 1, 2 or 5. Defaults to 1."),
  level: z.enum(GRID_LEVELS).optional().describe("standard is queued and reads the top 20 per pin, premium reads the top 20 in seconds, ultra reads the top 100. Defaults to standard."),
};

const scheduleFields = {
  frequency: z.enum(CAMPAIGN_FREQUENCIES).optional().describe("weekly, biweekly (every 2 weeks) or monthly (the first chosen weekday of each month). Defaults to weekly."),
  weekday: z.enum(WEEKDAYS).optional().describe("Day of the week the campaign runs. Defaults to monday."),
  hour: z.coerce.number().int().min(0).max(23).optional().describe("Hour of the day in time_zone, 0 to 23. Defaults to 9."),
  time_zone: z.string().max(64).optional().describe("IANA time zone of weekday and hour. Defaults to America/Sao_Paulo."),
};

const campaignId = z.string().min(1).max(64).describe("Campaign id from list_campaigns.");

async function owned(accountId: string, id: unknown): Promise<CampaignView> {
  const found = await readCampaign(accountId, String(id));
  if (!found) return fail("nao_achou");
  return found;
}

const listCampaignsAction = defineAction({
  name: "list_campaigns",
  description: "Campaigns of the account: scheduled rank grids with their keywords, grid shape, level, frequency, next run, credits per run and the result of the last run. Each campaign run lands in list_grids with its keyword.",
  scope: "read",
  method: "GET",
  path: "/campaigns",
  input: z.object({ profile_id: profileId.describe("Only campaigns of this profile. Omit for every profile.") }),
  output: z.object({ campaigns: z.array(campaign) }),
  async run({ accountId }, args) {
    const chosen = typeof args.profile_id === "string" ? [(await accountProfile(accountId, args.profile_id)).id] : "every";
    return { campaigns: (await listCampaigns(accountId, chosen)).map(view) };
  },
});

const createCampaignAction = defineAction({
  name: "create_campaign",
  description: `Schedule rank grids for 1 to ${KEYWORDS_MAX} keywords of a profile, with the same shape, level and spacing as run_grid. ${PRICES} A run is skipped, with an alert, when the balance does not cover all its grids. first_run now queues the first run right away.`,
  scope: "run",
  method: "POST",
  path: "/campaigns",
  idempotency: "replay",
  input: z.object({
    profile_id: profileId,
    keywords: keywordList,
    ...shapeFields,
    ...scheduleFields,
    language: z.string().regex(/^[a-z]{2}$/).default("en").describe("Two-letter search language."),
    center: gridCenterInput.optional(),
    first_run: z.enum(["now", "next_slot"]).default("now").describe("now runs the first time at the next scheduler call; next_slot waits for the first weekday and hour."),
    idempotency_key: idempotencyKey,
  }),
  output: campaign,
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const parsed = readCampaignInput({
      keywords: args.keywords,
      size: args.size ?? 7,
      pins: args.pins,
      spacingKm: args.spacing_km,
      level: args.level,
      frequency: args.frequency ?? "weekly",
      weekday: args.weekday ?? "monday",
      hour: args.hour ?? 9,
      timeZone: args.time_zone,
      language: args.language,
      center: args.center,
    });
    if (typeof parsed === "string") invalid(parsed);
    const saved = await createCampaign(context.accountId, profile.id, parsed, { runNow: args.first_run === "now" });
    if (!saved.ok) return fail(saved.codigo);
    return view(saved.campaign);
  },
});

const updateCampaignAction = defineAction({
  name: "update_campaign",
  description: "Change a campaign: keywords, profile, grid shape, level, spacing, grid centre, frequency, weekday, hour or time zone. Fields left out keep their value; center null puts the grid back on the business. Changing the weekday, hour or frequency moves the next run to the new time.",
  scope: "run",
  method: "POST",
  path: "/campaigns/{id}",
  input: z.object({
    id: campaignId,
    profile_id: profileId,
    keywords: keywordList.optional(),
    ...shapeFields,
    ...scheduleFields,
    language: z.string().regex(/^[a-z]{2}$/).optional().describe("Two-letter search language."),
    center: gridCenterInput.nullable().optional(),
  }),
  output: campaign,
  async run(context, args) {
    const profile = typeof args.profile_id === "string" ? await accountProfile(context.accountId, args.profile_id) : null;
    const current = await owned(context.accountId, args.id);
    await requireKeyWriter(context, current.profileId);
    if (profile) await requireKeyWriter(context, profile.id);
    const touchesShape = args.size !== undefined || args.pins !== undefined || args.spacing_km !== undefined || args.level !== undefined;
    const shape = touchesShape
      ? readShape({ size: args.size ?? current.shape.size, pins: args.pins ?? (args.size !== undefined ? undefined : current.shape.pins), spacingKm: args.spacing_km ?? spacingKm(current.shape.spacing), level: args.level ?? current.shape.level })
      : current.shape;
    if (typeof shape === "string") invalid(shape);
    const schedule = readSchedule({ frequency: args.frequency ?? current.schedule.frequency, weekday: args.weekday ?? current.schedule.weekday, hour: args.hour ?? current.schedule.hour, timeZone: args.time_zone ?? current.schedule.timeZone });
    if (typeof schedule === "string") invalid(schedule);
    const parsed = args.keywords ? readCampaignInput({ keywords: args.keywords, size: shape.size, pins: shape.pins, spacingKm: spacingKm(shape.spacing), level: shape.level, frequency: schedule.frequency, weekday: schedule.weekday, hour: schedule.hour, timeZone: schedule.timeZone, language: args.language ?? current.language }) : null;
    if (typeof parsed === "string") invalid(parsed);
    const center = args.center === undefined ? undefined : readCenterInput(args.center);
    if (center === "invalid") invalid("center");
    const saved = await updateCampaign(context.accountId, current.id, { shape, schedule, ...(parsed ? { keywords: parsed.keywords } : {}), ...(typeof args.language === "string" ? { language: args.language } : {}), ...(profile ? { profileId: profile.id } : {}), ...(center === undefined ? {} : { center }) });
    if (!saved.ok) return fail(saved.codigo);
    return view(saved.campaign);
  },
});

const pauseCampaign = defineAction({
  name: "pause_campaign",
  description: "Pause a campaign. Grids still queued for it are cancelled and nothing more is charged until it is resumed. The history stays.",
  scope: "write",
  method: "POST",
  path: "/campaigns/{id}/pause",
  input: z.object({ id: campaignId }),
  output: campaign,
  async run(context, args) {
    const current = await owned(context.accountId, args.id);
    await requireKeyWriter(context, current.profileId);
    const saved = await setCampaignActive(context.accountId, current.id, false);
    if (!saved.ok) return fail(saved.codigo);
    return view(saved.campaign);
  },
});

const resumeCampaign = defineAction({
  name: "resume_campaign",
  description: "Resume a paused campaign. The next run is the next chosen weekday and hour; missed runs are not made up.",
  scope: "run",
  method: "POST",
  path: "/campaigns/{id}/resume",
  input: z.object({ id: campaignId }),
  output: campaign,
  async run(context, args) {
    const current = await owned(context.accountId, args.id);
    await requireKeyWriter(context, current.profileId);
    const saved = await setCampaignActive(context.accountId, current.id, true);
    if (!saved.ok) return fail(saved.codigo);
    return view(saved.campaign);
  },
});

const deleteCampaignAction = defineAction({
  name: "delete_campaign",
  description: "Delete a campaign and its queued grids. Grids it already made stay in list_grids.",
  scope: "write",
  method: "POST",
  path: "/campaigns/{id}/delete",
  destructive: true,
  input: z.object({ id: campaignId }),
  output: z.object({ id: z.string(), deleted: z.literal(true) }),
  async run(context, args) {
    const current = await owned(context.accountId, args.id);
    await requireKeyWriter(context, current.profileId);
    if (!(await deleteCampaign(context.accountId, current.id))) return fail("nao_achou");
    return { id: current.id, deleted: true as const };
  },
});

const runCampaignNow = defineAction({
  name: "run_campaign_now",
  description: `Run every keyword of a campaign now, outside its schedule. ${PRICES} Refused with insufficient_credits when the balance does not cover the whole run. Grids that do not finish within this call keep running at the next scheduler call. Send idempotency_key so a retry cannot run it twice.`,
  scope: "run",
  method: "POST",
  path: "/campaigns/{id}/run",
  idempotency: "replay",
  input: z.object({ id: campaignId, idempotency_key: idempotencyKey }),
  output: z.object({
    campaign,
    runs: z.array(z.object({ keyword: z.string(), status: z.enum(["pending", "running", "done", "skipped_balance", "failed", "cancelled"]).describe("pending and running finish at a later scheduler call."), gridId: z.string().nullable().describe("Grid id for get_grid once done."), credits: z.number() })),
  }),
  async run(context, args) {
    const current = await owned(context.accountId, args.id);
    await requireKeyWriter(context, current.profileId);
    const queued = await queueCampaignNow(context.accountId, current.id, new Date());
    if (!queued.ok) {
      if (queued.codigo === "saldo") return fail("saldo");
      if (queued.codigo === "pausada") throw new AccountApiError(409, "paused", "The campaign is paused. Call resume_campaign first.");
      return fail(queued.codigo === "sem_perfil" ? "sem_perfil" : "nao_achou");
    }
    await runCampaigns(liveDeps(), { campaignId: current.id, budgetMs: RUN_NOW_BUDGET_MS, maxGrids: KEYWORDS_MAX, concurrency: 4 });
    const [after, runs] = await Promise.all([readCampaign(context.accountId, current.id), slotRuns(current.id, queued.slotAt)]);
    const statuses = ["pending", "running", "done", "skipped_balance", "failed", "cancelled"] as const;
    return {
      campaign: view(after ?? current),
      runs: runs.map((run) => ({ keyword: run.keyword, status: statuses.find((s) => s === run.status) ?? "failed", gridId: run.gridId, credits: run.credits })),
    };
  },
});

export const CAMPAIGN_ACTIONS: AccountAction[] = [listCampaignsAction, createCampaignAction, updateCampaignAction, pauseCampaign, resumeCampaign, deleteCampaignAction, runCampaignNow];
