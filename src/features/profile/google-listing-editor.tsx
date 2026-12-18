"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";

import { prepareGoogleListing, saveGoogleListing } from "@/features/profile/google-listing-actions";
import {
  DESCRIPTION_MAX,
  DAYS,
  DAY_INTERVALS_MAX,
  SERVICE_DESCRIPTION_MAX,
  SERVICE_NAME_MAX,
  type Day,
  type Edit,
  type GoogleListing,
  type EditPart,
  type Period,
  type GoogleService,
} from "@/platform/google-business/listing";

type Interval = { abre: string; fecha: string };
type EditedDay = { open: boolean; allDay: boolean; intervals: Interval[] };
type Fields =
  | { parte: "descricao"; descricao: string }
  | { parte: "horario"; dias: Record<Day, EditedDay> }
  | { parte: "servicos"; servicos: GoogleService[] };

type Phase =
  | { tipo: "parado"; aviso?: string }
  | { tipo: "editando"; campos: Fields; erro?: string }
  | { tipo: "previa"; campos: Fields; edit: Edit; assinatura: string; erro?: string };

const DEFAULT: Interval = { abre: "09:00", fecha: "18:00" };

function daysOf(hours: readonly Period[]): Record<Day, EditedDay> {
  const output = {} as Record<Day, EditedDay>;
  for (const day of DAYS) {
    const ofDay = hours.filter((p) => p.dia === day);
    const allDay = ofDay.length === 1 && ofDay[0].abre === "00:00" && ofDay[0].fecha === "24:00";
    output[day] = { open: ofDay.length > 0, allDay, intervals: ofDay.length && !allDay ? ofDay.map(({ abre, fecha }) => ({ abre, fecha })) : [{ ...DEFAULT }] };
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

function inputOf(c: Fields): Edit {
  if (c.parte === "descricao") return { descricao: c.descricao };
  if (c.parte === "horario") return { horario: hoursOf(c.dias) };
  return { servicos: c.servicos };
}

export function GoogleListingEditor({ ficha, local, podeEditar }: { ficha: GoogleListing; local: string; podeEditar: boolean }) {
  const t = useTranslations("app.fichaGoogle");
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ tipo: "parado" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));

  const open = (part: EditPart) => {
    const fields: Fields =
      part === "descricao" ? { parte: part, descricao: ficha.descricao } : part === "horario" ? { parte: part, dias: daysOf(ficha.horario) } : { parte: part, servicos: ficha.servicos.map((s) => ({ ...s })) };
    setPhase({ tipo: "editando", campos: fields });
  };

  const viewPreview = (fields: Fields) =>
    begin(async () => {
      const r = await prepareGoogleListing(inputOf(fields)).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ tipo: "editando", campos: fields, erro: errorOf(r.erro) });
      setPhase({ tipo: "previa", campos: fields, edit: r.edit, assinatura: r.assinatura });
    });

  const send = (f: Extract<Phase, { tipo: "previa" }>) =>
    begin(async () => {
      const r = await saveGoogleListing(f.edit, f.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, erro: errorOf(r.erro) });
      setPhase({ tipo: "parado", aviso: t("saved") });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ tipo: "parado" });
  };

  const dayName = (d: Day) => t(`days.${d}`);
  const dayRow = (hours: readonly Period[], day: Day) => {
    const ofDay = hours.filter((p) => p.dia === day);
    if (!ofDay.length) return t("closed");
    if (ofDay.length === 1 && ofDay[0].abre === "00:00" && ofDay[0].fecha === "24:00") return t("allDay");
    return ofDay.map((p) => `${p.abre}–${p.fecha}`).join(", ");
  };

  let window: ReactNode = null;
  if (phase.tipo === "editando") {
    window = <Form campos={phase.campos} erro={phase.erro} pendente={pending} changes={(fields) => setPhase({ tipo: "editando", campos: fields })} previa={viewPreview} close={close} />;
  }
  if (phase.tipo === "previa") {
    const e = phase.edit;
    let before: ReactNode = null;
    let after: ReactNode = null;
    if (e.descricao !== undefined) {
      before = <p className="oml-p profile-desc">{ficha.descricao || t("empty")}</p>;
      after = <p className="oml-p profile-desc">{e.descricao || t("empty")}</p>;
    } else if (e.horario) {
      const table = (h: readonly Period[]) => (
        <dl className="fg-days">
          {DAYS.map((d) => (
            <div key={d} className="fg-day">
              <dt>{dayName(d)}</dt>
              <dd>{dayRow(h, d)}</dd>
            </div>
          ))}
        </dl>
      );
      before = table(ficha.horario);
      after = table(e.horario);
    } else if (e.servicos) {
      const names = (l: readonly GoogleService[]) =>
        l.length ? (
          <ul className="profile-chips">
            {l.map((s) => (
              <li key={s.nome} className="oml-chip profile-chip">
                {s.nome}
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("empty")}</p>
        );
      before = names(ficha.servicos);
      after = names(e.servicos);
    }
    window = (
      <section className="oml-col fg-board" data-listing-preview="">
        <h3 className="oml-h2" id="ficha-google-janela">
          {t("confirmTitle")}
        </h3>
        <p className="oml-s">{t("confirmText")}</p>
        <div className="oml-g2 fg-compare">
          <div className="oml-col fg-side">
            <p className="oml-k">{t("before")}</p>
            {before}
          </div>
          <div className="oml-col fg-side fg-side--new">
            <p className="oml-k">{t("after")}</p>
            {after}
          </div>
        </div>
        {e.servicos && ficha.estruturados ? <p className="oml-s">{t("structuredKept", { n: ficha.estruturados })}</p> : null}
        {phase.erro ? (
          <p className="oml-p oml-bad" role="alert">
            {phase.erro}
          </p>
        ) : null}
        <div className="oml-row">
          <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => send(phase)} data-listing-send="">
            {pending ? t("sending") : t("send")}
          </button>
          <button type="button" className="oml-btn2" disabled={pending} onClick={() => setPhase({ tipo: "editando", campos: phase.campos })}>
            {t("back")}
          </button>
        </div>
      </section>
    );
  }

  const button = (part: EditPart) =>
    podeEditar ? (
      <button type="button" className="oml-btn2 oml-sm" onClick={() => open(part)} data-listing-edit={part}>
        {t("edit")}
      </button>
    ) : null;

  return (
    <div className="oml-col fg" data-listing-google="connected">
      {window ? <Window close={close}>{window}</Window> : null}
      <p className="oml-s">{t("profile", { local })}</p>
      {!podeEditar ? <p className="oml-s">{t("ownerOnly")}</p> : null}
      {phase.tipo === "parado" && phase.aviso ? (
        <p className="oml-p oml-ok" role="status">
          {phase.aviso}
        </p>
      ) : null}

      <div className="oml-col fg-part" data-listing-part="description">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("description")}</h3>
          {button("descricao")}
        </div>
        {ficha.descricao ? <p className="oml-p profile-desc">{ficha.descricao}</p> : <p className="oml-s">{t("empty")}</p>}
      </div>

      <div className="oml-col fg-part" data-listing-part="hours">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("hours")}</h3>
          {button("horario")}
        </div>
        <dl className="fg-days">
          {DAYS.map((d) => (
            <div key={d} className="fg-day">
              <dt>{dayName(d)}</dt>
              <dd>{dayRow(ficha.horario, d)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="oml-col fg-part" data-listing-part="services">
        <div className="oml-row oml-sp">
          <h3 className="oml-h3">{t("services")}</h3>
          {ficha.canServices ? button("servicos") : null}
        </div>
        {ficha.servicos.length ? (
          <ul className="profile-chips">
            {ficha.servicos.map((s) => (
              <li key={s.nome} className="oml-chip profile-chip">
                {s.nome}
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("empty")}</p>
        )}
        <p className="oml-s">
          {ficha.canServices ? t("servicesNote", { n: ficha.estruturados }) : t("servicesLocked")} <Link href="/app/services">{t("servicesList")}</Link>
        </p>
        <p className="oml-s">{t("productsNote")}</p>
      </div>
    </div>
  );
}

function Form({
  campos,
  erro,
  pendente,
  changes,
  previa,
  close: closePanel,
}: {
  campos: Fields;
  erro?: string;
  pendente: boolean;
  changes: (c: Fields) => void;
  previa: (c: Fields) => void;
  close: () => void;
}) {
  const t = useTranslations("app.fichaGoogle");
  const id = useId();
  let body: ReactNode = null;
  let title = "";

  if (campos.parte === "descricao") {
    title = t("editDescription");
    body = (
      <label className="oml-col fg-field">
        <span className="oml-s">{t("description")}</span>
        <textarea className="oml-in fg-text" rows={8} maxLength={DESCRIPTION_MAX} value={campos.descricao} onChange={(e) => changes({ ...campos, descricao: e.target.value })} />
        <span className="oml-s" aria-live="polite">
          {t("count", { n: [...campos.descricao].length, max: DESCRIPTION_MAX })}
        </span>
      </label>
    );
  }

  if (campos.parte === "horario") {
    title = t("editHours");
    const days = campos.dias;
    const swap = (day: Day, d: Partial<EditedDay>) => changes({ ...campos, dias: { ...days, [day]: { ...days[day], ...d } } });
    const copyFirst = () => {
      const base = DAYS.map((d) => days[d]).find((d) => d.open);
      if (!base) return;
      const nova = { ...days };
      for (const d of DAYS) if (nova[d].open) nova[d] = { ...base, intervals: base.intervals.map((i) => ({ ...i })) };
      changes({ ...campos, dias: nova });
    };
    body = (
      <div className="oml-col fg-hours">
        <p className="oml-s">{t("hoursHint")}</p>
        {DAYS.map((day) => {
          const d = days[day];
          return (
            <fieldset key={day} className="fg-line-day" data-day={day}>
              <legend className="fg-name-day">{t(`days.${day}`)}</legend>
              <label className="oml-row fg-check">
                <input type="checkbox" checked={d.open} onChange={(e) => swap(day, { open: e.target.checked })} />
                <span>{d.open ? t("open") : t("closed")}</span>
              </label>
              {d.open ? (
                <label className="oml-row fg-check">
                  <input type="checkbox" checked={d.allDay} onChange={(e) => swap(day, { allDay: e.target.checked })} />
                  <span>{t("allDay")}</span>
                </label>
              ) : null}
              {d.open && !d.allDay ? (
                <div className="oml-col fg-intervals">
                  {d.intervals.map((iv, n) => (
                    <div key={n} className="oml-row fg-interval">
                      <input
                        className="oml-in fg-time"
                        type="time"
                        required
                        aria-label={t("opensAt", { day: t(`days.${day}`) })}
                        value={iv.abre}
                        onChange={(e) => swap(day, { intervals: d.intervals.map((x, k) => (k === n ? { ...x, abre: e.target.value } : x)) })}
                      />
                      <span aria-hidden="true">–</span>
                      <input
                        className="oml-in fg-time"
                        type="time"
                        required
                        aria-label={t("closesAt", { day: t(`days.${day}`) })}
                        value={iv.fecha}
                        onChange={(e) => swap(day, { intervals: d.intervals.map((x, k) => (k === n ? { ...x, fecha: e.target.value } : x)) })}
                      />
                      {d.intervals.length > 1 ? (
                        <button type="button" className="oml-btn3 oml-sm" onClick={() => swap(day, { intervals: d.intervals.filter((_, k) => k !== n) })}>
                          {t("removeInterval")}
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {d.intervals.length < DAY_INTERVALS_MAX ? (
                    <button
                      type="button"
                      className="oml-btn3 oml-sm fg-more"
                      onClick={() => swap(day, { intervals: [...d.intervals, { abre: d.intervals.at(-1)?.fecha ?? DEFAULT.abre, fecha: DEFAULT.fecha }] })}
                    >
                      {t("addInterval")}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          );
        })}
        <button type="button" className="oml-btn3 oml-sm fg-more" onClick={copyFirst}>
          {t("copyFirst")}
        </button>
      </div>
    );
  }

  if (campos.parte === "servicos") {
    title = t("editServices");
    const list = campos.servicos;
    const swap = (n: number, s: Partial<GoogleService>) => changes({ ...campos, servicos: list.map((x, k) => (k === n ? { ...x, ...s } : x)) });
    body = (
      <div className="oml-col fg-services">
        <p className="oml-s">{t("servicesHint")}</p>
        {list.map((s, n) => (
          <div key={n} className="oml-col fg-service" data-service="">
            <div className="oml-row fg-service-top">
              <input
                className="oml-in fg-service-name"
                required
                maxLength={SERVICE_NAME_MAX}
                aria-label={t("serviceName")}
                placeholder={t("serviceName")}
                value={s.nome}
                onChange={(e) => swap(n, { nome: e.target.value })}
              />
              <button type="button" className="oml-btn3 oml-sm" onClick={() => changes({ ...campos, servicos: list.filter((_, k) => k !== n) })}>
                {t("removeService")}
              </button>
            </div>
            <textarea
              className="oml-in"
              rows={2}
              maxLength={SERVICE_DESCRIPTION_MAX}
              aria-label={t("serviceDescription")}
              placeholder={t("serviceDescription")}
              value={s.descricao}
              onChange={(e) => swap(n, { descricao: e.target.value })}
            />
          </div>
        ))}
        <button type="button" className="oml-btn2 oml-sm fg-more" onClick={() => changes({ ...campos, servicos: [...list, { nome: "", descricao: "" }] })}>
          {t("addService")}
        </button>
      </div>
    );
  }

  return (
    <form
      className="oml-col fg-board"
      aria-describedby={`${id}-dica`}
      data-listing-form={campos.parte}
      onSubmit={(e) => {
        e.preventDefault();
        previa(campos);
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {title}
      </h3>
      <p className="oml-s" id={`${id}-dica`}>
        {t("previewHint")}
      </p>
      {body}
      {erro ? (
        <p className="oml-p oml-bad" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="submit" className="oml-btn" disabled={pendente} aria-busy={pendente} data-listing-preview="">
          {t("preview")}
        </button>
        <button type="button" className="oml-btn2" disabled={pendente} onClick={closePanel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

export function Window({ close: closePanel, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="oml-dialog fg-window"
      aria-labelledby="ficha-google-janela"
      onCancel={(e) => {
        e.preventDefault();
        closePanel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePanel();
      }}
    >
      {children}
    </dialog>
  );
}
