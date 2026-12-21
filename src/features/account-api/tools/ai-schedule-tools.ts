import "server-only";

import { z } from "zod";

import { AI_COUNTRIES, AI_ENGINES, GRID_ENGINES, MAX_SEARCHES, type AiCountry } from "@/features/ai-overview/read";
import { AI_FREQUENCIES, readAiScheduleInput, type AiScheduleError } from "@/features/ai-overview/schedule-model";
import { deleteAiSchedule, listAiSchedules, readAiSchedule, runAiScheduleNow, saveAiSchedule, setAiScheduleActive, setAiScheduleGrid, type AiScheduleView } from "@/features/ai-overview/schedule-store";
import { AI_GRID_SIZES, MAX_PROMPT_LENGTH, readScheduleGrid } from "@/features/ai-grid/model";
import { SPACING_METERS } from "@/features/grid/lattice";
import { WEEKDAYS } from "@/features/campaigns/model";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { accountProfile, fail, idempotencyKey, isoDate, profileId } from "@/features/account-api/shared";

const COUNTRIES = Object.keys(AI_COUNTRIES) as [AiCountry, ...AiCountry[]];

const INPUT_ERRORS: Record<AiScheduleError, string> = {
  searches: `searches: send 1 to ${MAX_SEARCHES} searches.`,
  engines: "engines: send at least one engine.",
  country: "country is not supported.",
  frequency: "frequency must be weekly or monthly.",
  weekday: "weekday is not a day of the week.",
  hour: "hour must be 0 to 23.",
  time_zone: "time_zone is not a known IANA time zone, for example America/Sao_Paulo.",
};

const PRICES = `Each run asks every search on every engine and costs ${priceOf("visaoIaBusca")} per search on Google's AI answer, AI Mode, ChatGPT and Gemini, ${priceOf("aiAnswerClaude")} on Claude and ${priceOf("aiAnswerPerplexity")} on Perplexity, the same as run_ai_overview. ${PRICE_NOTE}`;

const historyRun = z.object({
  at: isoDate,
  checked: z.number().describe("Answers read."),
  cited: z.number().describe("Answers that named the business."),
  percent: z.number().nullable().describe("cited / checked, 0 to 100."),
  change: z.number().nullable().describe("Points up or down from the run before. null for the first run."),
});

const scheduleGrid = z.object({
  prompt: z.string().min(3).max(MAX_PROMPT_LENGTH),
  engines: z.array(z.enum(GRID_ENGINES)).min(1).max(GRID_ENGINES.length),
  size: z.coerce.number().int().refine((n) => (AI_GRID_SIZES as readonly number[]).includes(n), "size must be 3 or 5"),
  spacing_km: z.coerce.number().refine((n) => SPACING_METERS.map((m) => m / 1000).includes(n), "spacing_km is not a grid spacing"),
});

const schedule = z.object({
  id: z.string(),
  profile: z.object({ id: z.string(), name: z.string() }),
  searches: z.array(z.string()),
  engines: z.array(z.enum(AI_ENGINES)),
  country: z.enum(COUNTRIES),
  frequency: z.enum(AI_FREQUENCIES),
  weekday: z.enum(WEEKDAYS),
  hour: z.number().describe("Hour of the day, 0 to 23, in timeZone."),
  timeZone: z.string(),
  active: z.boolean().describe("false while paused."),
  nextAt: isoDate.describe("When the next run is due."),
  lastAt: isoDate.nullable(),
  lastStatus: z.enum(["ok", "partial", "balance", "failed", "no_profile"]).nullable().describe("ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged."),
  creditsPerRun: z.number().describe("Price of one run with any running discount, the AI grid included."),
  creditsPerMonth: z.number().describe("Estimated credits a month at this frequency."),
  grid: scheduleGrid.nullable().describe("AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true."),
  history: z.array(historyRun).describe("Scheduled and run-now runs, newest first, up to 24."),
});

const LAST_STATUSES = ["ok", "partial", "balance", "failed", "no_profile"] as const;

function view(s: AiScheduleView) {
  return {
    id: s.id,
    profile: { id: s.profileId, name: s.profileName },
    searches: s.searches,
    engines: s.engines,
    country: s.country,
    frequency: s.schedule.frequency,
    weekday: WEEKDAYS[s.schedule.weekday]!,
    hour: s.schedule.hour,
    timeZone: s.schedule.timeZone,
    active: s.active,
    nextAt: s.nextAt.toISOString(),
    lastAt: s.lastAt?.toISOString() ?? null,
    lastStatus: LAST_STATUSES.find((x) => x === s.lastStatus) ?? null,
    creditsPerRun: s.cost.perRun,
    creditsPerMonth: s.cost.perMonth,
    grid: s.grid ? { prompt: s.grid.prompt, engines: s.grid.engines, size: s.grid.size, spacing_km: s.grid.spacing / 1000 } : null,
    history: s.history.map((h) => ({ at: h.at.toISOString(), checked: h.checked, cited: h.cited, percent: h.percent, change: h.change })),
  };
}

async function owned(accountId: string, args: Record<string, unknown>): Promise<AiScheduleView> {
  const profile = await accountProfile(accountId, args.profile_id);
  const found = await readAiSchedule(accountId, profile.id);
  if (!found) return fail("nao_achou");
  return found;
}

const listSchedules = defineAction({
  name: "list_ai_visibility_schedules",
  description: "Scheduled AI visibility checks of the account: searches, engines, frequency, next run, price per run, monthly estimate and the history of runs with the trend.",
  scope: "read",
  method: "GET",
  path: "/ai-overview/schedules",
  input: z.object({ profile_id: profileId.describe("Only the schedule of this profile. Omit for every profile.") }),
  output: z.object({ schedules: z.array(schedule) }),
  async run({ accountId }, args) {
    const chosen = typeof args.profile_id === "string" ? (await accountProfile(accountId, args.profile_id)).id : undefined;
    return { schedules: (await listAiSchedules(accountId, chosen)).map(view) };
  },
});

const saveSchedule = defineAction({
  name: "save_ai_visibility_schedule",
  description: `Create or change the AI visibility schedule of a profile: up to ${MAX_SEARCHES} searches asked weekly or monthly on the chosen engines. One schedule per profile. ${PRICES} A run the balance does not cover is skipped. Changing the day, hour or frequency moves the next run.`,
  scope: "run",
  method: "POST",
  path: "/ai-overview/schedules",
  idempotency: "replay",
  input: z.object({
    profile_id: profileId,
    searches: z.array(z.string().min(1).max(120)).min(1).max(MAX_SEARCHES),
    engines: z.array(z.enum(AI_ENGINES)).min(1).max(AI_ENGINES.length).default(["google"]),
    country: z.enum(COUNTRIES).default("US").describe("Search country."),
    frequency: z.enum(AI_FREQUENCIES).default("weekly").describe("weekly, or monthly on the first chosen weekday of each month."),
    weekday: z.enum(WEEKDAYS).default("monday"),
    hour: z.coerce.number().int().min(0).max(23).default(9).describe("Hour of the day in time_zone, 0 to 23."),
    time_zone: z.string().max(64).optional().describe("IANA time zone of weekday and hour. Defaults to America/Sao_Paulo."),
    grid: scheduleGrid.nullable().optional().describe(`AI grid to read on every run, priced at ${priceOf("visaoIaBusca")} per point and engine on top of the checks. null removes it; leave it out to keep the current one.`),
    idempotency_key: idempotencyKey,
  }),
  output: schedule,
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const parsed = readAiScheduleInput({ searches: args.searches, engines: args.engines, country: args.country, frequency: args.frequency, weekday: args.weekday, hour: args.hour, timeZone: args.time_zone });
    if (typeof parsed === "string") throw new AccountApiError(400, "invalid_params", INPUT_ERRORS[parsed]);
    const saved = await saveAiSchedule(context.accountId, profile.id, parsed);
    if (args.grid === undefined) return view(saved);
    const raw = args.grid as { prompt: string; engines: string[]; size: number; spacing_km: number } | null;
    const grid = readScheduleGrid(raw ? { prompt: raw.prompt, engines: raw.engines, size: raw.size, spacing: Math.round(raw.spacing_km * 1000) } : null);
    if (grid === "invalid") throw new AccountApiError(400, "invalid_params", "grid: send prompt, engines (google, ai_mode), size 3 or 5 and spacing_km.");
    return view((await setAiScheduleGrid(context.accountId, profile.id, grid)) ?? saved);
  },
});

const pauseSchedule = defineAction({
  name: "pause_ai_visibility_schedule",
  description: "Pause the AI visibility schedule of a profile. Nothing more is charged until it is resumed. The history stays.",
  scope: "write",
  method: "POST",
  path: "/ai-overview/schedules/pause",
  input: z.object({ profile_id: profileId }),
  output: schedule,
  async run(context, args) {
    const current = await owned(context.accountId, args);
    await requireKeyWriter(context, current.profileId);
    const saved = await setAiScheduleActive(context.accountId, current.profileId, false);
    return saved ? view(saved) : fail("nao_achou");
  },
});

const resumeSchedule = defineAction({
  name: "resume_ai_visibility_schedule",
  description: "Resume a paused AI visibility schedule. The next run is the next chosen weekday and hour; missed runs are not made up.",
  scope: "run",
  method: "POST",
  path: "/ai-overview/schedules/resume",
  input: z.object({ profile_id: profileId }),
  output: schedule,
  async run(context, args) {
    const current = await owned(context.accountId, args);
    await requireKeyWriter(context, current.profileId);
    const saved = await setAiScheduleActive(context.accountId, current.profileId, true);
    return saved ? view(saved) : fail("nao_achou");
  },
});

const runNow = defineAction({
  name: "run_ai_visibility_schedule_now",
  description: `Run the AI visibility schedule of a profile now, outside its timing; the next scheduled run stays. ${PRICES} Refused with insufficient_credits when the balance does not cover the run. Send idempotency_key so a retry cannot run it twice.`,
  scope: "run",
  method: "POST",
  path: "/ai-overview/schedules/run",
  idempotency: "replay",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ schedule, checked: z.number(), failed: z.number().describe("Lookups that failed and were not charged."), cited: z.number(), creditsCharged: z.number() }),
  async run(context, args) {
    const current = await owned(context.accountId, args);
    await requireKeyWriter(context, current.profileId);
    const done = await runAiScheduleNow(context.accountId, current.profileId, current.cost.perRun);
    if (!done.ok) {
      if (done.codigo === "saldo") return fail("saldo");
      if (done.codigo === "nao_achou" || done.codigo === "sem_perfil") return fail(done.codigo);
      return fail(done.codigo === "confirmar" ? "api" : done.codigo);
    }
    return { schedule: view(done.schedule), checked: done.result.feitas, failed: done.result.falharam, cited: done.result.citado, creditsCharged: done.result.charged };
  },
});

const deleteSchedule = defineAction({
  name: "delete_ai_visibility_schedule",
  description: "Delete the AI visibility schedule of a profile. Checks it already made stay in get_ai_overview.",
  scope: "write",
  method: "POST",
  path: "/ai-overview/schedules/delete",
  destructive: true,
  input: z.object({ profile_id: profileId }),
  output: z.object({ profileId: z.string(), deleted: z.literal(true) }),
  async run(context, args) {
    const current = await owned(context.accountId, args);
    await requireKeyWriter(context, current.profileId);
    if (!(await deleteAiSchedule(context.accountId, current.profileId))) return fail("nao_achou");
    return { profileId: current.profileId, deleted: true as const };
  },
});

export const AI_SCHEDULE_ACTIONS: AccountAction[] = [listSchedules, saveSchedule, pauseSchedule, resumeSchedule, runNow, deleteSchedule];
