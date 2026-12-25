import { DAYS, type Day, type Edit, type GoogleService, type Period } from "@/platform/google-business/listing";

type Interval = { opens: string; closes: string };
export type EditedDay = { open: boolean; allDay: boolean; intervals: Interval[] };
export type Fields =
  | { part: "descricao"; description: string }
  | { part: "horario"; days: Record<Day, EditedDay> }
  | { part: "servicos"; services: GoogleService[] };

export const DEFAULT_INTERVAL: Interval = { opens: "09:00", closes: "18:00" };

export function daysOf(hours: readonly Period[]): Record<Day, EditedDay> {
  const output = {} as Record<Day, EditedDay>;
  for (const day of DAYS) {
    const ofDay = hours.filter((p) => p.day === day);
    const allDay = ofDay.length === 1 && ofDay[0].opens === "00:00" && ofDay[0].closes === "24:00";
    output[day] = { open: ofDay.length > 0, allDay, intervals: ofDay.length && !allDay ? ofDay.map(({ opens, closes }) => ({ opens, closes })) : [{ ...DEFAULT_INTERVAL }] };
  }
  return output;
}

function hoursOf(days: Record<Day, EditedDay>): Period[] {
  return DAYS.flatMap((day) => {
    const d = days[day];
    if (!d.open) return [];
    if (d.allDay) return [{ day: day, opens: "00:00", closes: "24:00" }];
    return d.intervals.map((i) => ({ dia: day, opens: i.opens, closes: i.closes }));
  });
}

export function inputOf(c: Fields): Edit {
  if (c.part === "descricao") return { descricao: c.description };
  if (c.part === "horario") return { horario: hoursOf(c.days) };
  return { servicos: c.services };
}
