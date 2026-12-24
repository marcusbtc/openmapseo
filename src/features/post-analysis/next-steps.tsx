import { ArrowRight, CalendarClock, CircleCheck, ImageOff, MousePointerClick, PenLine, Plug, TriangleAlert, type LucideIcon } from "lucide-react";

import Link from "@/ui/app/link";

import type { Pulse, StepKind } from "./pulse";
import { POSTS_ANCHOR, WRITE_POST, type PostTexts } from "./texts";

const ICONS: Record<StepKind, LucideIcon> = { rejected: TriangleAlert, first: PenLine, late: PenLine, schedule: CalendarClock, photos: ImageOff, buttons: MousePointerClick, connect: Plug };
const PLACES: Record<StepKind, string> = { rejected: `#${POSTS_ANCHOR}`, first: WRITE_POST, late: WRITE_POST, schedule: "/app/posts", photos: `#${POSTS_ANCHOR}`, buttons: `#${POSTS_ANCHOR}`, connect: "/app/connections" };

function Step({ kind, values, t }: { kind: StepKind; values: Record<string, number>; t: PostTexts }) {
  const Icon = ICONS[kind];
  return (
    <li>
      <span className="pa-step-icon" data-kind={kind}>
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="pa-step-text">
        <h3 className="oml-h3">{t(`steps.${kind}.title`, values)}</h3>
        <p className="oml-p">{t(`steps.${kind}.text`, values)}</p>
        <Link className="pa-link" href={PLACES[kind]}>
          {t(`steps.${kind}.action`)}
          <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

export function NextSteps({ steps, pulse, rejected, t }: { steps: StepKind[]; pulse: Pulse; rejected: number; t: PostTexts }) {
  const values: Partial<Record<StepKind, Record<string, number>>> = {
    rejected: { n: rejected },
    late: { n: pulse.sinceLast ?? 0 },
    photos: { n: pulse.photos.missing, of: pulse.photos.of },
    buttons: { n: pulse.buttons.missing, of: pulse.buttons.of },
  };
  return (
    <section className="oml-card" aria-labelledby="pa-steps">
      <h2 className="oml-h2" id="pa-steps">
        {t("stepsTitle")}
      </h2>
      {steps.length ? (
        <ul className="pa-steps">
          {steps.map((kind) => (
            <Step key={kind} kind={kind} values={values[kind] ?? {}} t={t} />
          ))}
        </ul>
      ) : (
        <p className="oml-p pa-calm">
          <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
          {t("stepsNone")}
        </p>
      )}
    </section>
  );
}
