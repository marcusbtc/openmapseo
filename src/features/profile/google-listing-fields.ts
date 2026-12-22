import { DAYS, type Day, type Edit, type GoogleService, type Period } from "@/platform/google-business/listing";

type Interval = { abre: string; fecha: string };
export type EditedDay = { open: boolean; allDay: boolean; intervals: Interval[] };
export type Fields =
  | { parte: "descricao"; descricao: string }
  | { parte: "horario"; dias: Record<Day, EditedDay> }
  | { parte: "servicos"; servicos: GoogleService[] };

export const DEFAULT_INTERVAL: Interval = { abre: "09:00", fecha: "18:00" };

export function daysOf(hours: readonly Period[]): Record<Day, EditedDay> {
  const output = {} as Record<Day, EditedDay>;
  for (const day of DAYS) {
    const ofDay = hours.filter((p) => p.dia === day);
    const allDay = ofDay.length === 1 && ofDay[0].abre === "00:00" && ofDay[0].fecha === "24:00";
    output[day] = { open: ofDay.length > 0, allDay, intervals: ofDay.length && !allDay ? ofDay.map(({ abre, fecha }) => ({ abre, fecha })) : [{ ...DEFAULT_INTERVAL }] };
  }
  return output;
}

function hoursOf(days: Record<Day, EditedDay>): Period[] {
  return DAYS.flatMap((day) => {
    const d = days[day];
    if (!d.open) return [];
    if (d.allDay) return [{ dia: day, abre: "00:00", fecha: "24:00" }];
    return d.intervals.map((i) => ({ dia: day, abre: i.abre, fecha: i.fecha }));
  });
}

export function inputOf(c: Fields): Edit {
  if (c.parte === "descricao") return { descricao: c.descricao };
  if (c.parte === "horario") return { horario: hoursOf(c.dias) };
  return { servicos: c.servicos };
}
