const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const WEEKS_SHOWN = 26;
const RECENT_DAYS = 30;
const SILENCE_WEEKS = 3;
const RECENT_POSTS = 10;

export type PostMark = { day: string; image: boolean; button: boolean };
export type Week = { from: string; to: string; marks: PostMark[] };
export type Pace = "none" | "onPace" | "late" | "quiet";
export type Silence = { start: number; length: number };
export type Lacking = { missing: number; of: number };

export type Pulse = {
  last: string | null;
  sinceLast: number | null;
  averageGap: number | null;
  recent: number;
  weeks: Week[];
  activeWeeks: number;
  silence: Silence | null;
  photos: Lacking;
  buttons: Lacking;
  pace: Pace;
};

const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayAt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((time(to) - time(from)) / DAY_MS));

function paceOf(sinceLast: number | null): Pace {
  if (sinceLast === null) return "none";
  if (sinceLast <= WEEK_DAYS) return "onPace";
  return sinceLast <= RECENT_DAYS ? "late" : "quiet";
}

function weeksOf(marks: PostMark[], today: string, capped: boolean): Week[] {
  const oldest = marks.at(-1);
  const known = capped && oldest ? Math.min(WEEKS_SHOWN, Math.floor(daysBetween(oldest.day, today) / WEEK_DAYS) + 1) : WEEKS_SHOWN;
  return Array.from({ length: known }, (_, index) => {
    const age = known - 1 - index;
    const end = time(today) - age * WEEK_DAYS * DAY_MS;
    return {
      from: dayAt(end - (WEEK_DAYS - 1) * DAY_MS),
      to: dayAt(end),
      marks: marks.filter((mark) => Math.floor(daysBetween(mark.day, today) / WEEK_DAYS) === age),
    };
  });
}

function longestSilence(weeks: Week[]): Silence | null {
  let best: Silence | null = null;
  let start: number | null = null;
  weeks.forEach((week, index) => {
    if (week.marks.length) {
      start = index + 1;
      return;
    }
    if (start === null) return;
    const length = index - start + 1;
    if (length >= SILENCE_WEEKS && length >= (best?.length ?? 0)) best = { start, length };
  });
  return best;
}

function lacking(marks: PostMark[], part: "image" | "button"): Lacking {
  const recent = marks.slice(0, RECENT_POSTS);
  return { missing: recent.filter((mark) => !mark[part]).length, of: recent.length };
}

export function pulseOf(marks: readonly PostMark[], today: string, { capped = false }: { capped?: boolean } = {}): Pulse {
  const sorted = [...marks].sort((a, b) => b.day.localeCompare(a.day));
  const last = sorted[0]?.day ?? null;
  const first = sorted.at(-1)?.day ?? null;
  const sinceLast = last ? daysBetween(last, today) : null;
  const weeks = weeksOf(sorted, today, capped);
  return {
    last,
    sinceLast,
    averageGap: first && last && sorted.length > 1 ? Math.round(daysBetween(first, last) / (sorted.length - 1)) : null,
    recent: sorted.filter((mark) => daysBetween(mark.day, today) < RECENT_DAYS).length,
    weeks,
    activeWeeks: weeks.filter((week) => week.marks.length > 0).length,
    silence: longestSilence(weeks),
    photos: lacking(sorted, "image"),
    buttons: lacking(sorted, "button"),
    pace: paceOf(sinceLast),
  };
}

export type StepKind = "rejected" | "first" | "late" | "schedule" | "photos" | "buttons" | "connect";
const MAX_STEPS = 3;

export function stepsOf(pulse: Pulse, { rejected, nextScheduled, linked }: { rejected: number; nextScheduled: Date | null; linked: boolean }): StepKind[] {
  const steps: StepKind[] = [];
  if (rejected) steps.push("rejected");
  if (!nextScheduled) steps.push(pulse.pace === "none" ? "first" : pulse.pace === "onPace" ? "schedule" : "late");
  if (pulse.photos.missing) steps.push("photos");
  if (pulse.buttons.missing * 2 > pulse.buttons.of) steps.push("buttons");
  if (!linked) steps.push("connect");
  return steps.slice(0, MAX_STEPS);
}

export type Rival = { name: string; recent: number; last: string | null };

export function standingAmong(own: number, rivals: readonly Rival[]): "ahead" | "behind" | "level" | null {
  if (!rivals.length) return null;
  const ahead = rivals.filter((rival) => rival.recent > own).length;
  const behind = rivals.filter((rival) => rival.recent < own).length;
  return ahead > behind ? "behind" : behind > ahead ? "ahead" : "level";
}
