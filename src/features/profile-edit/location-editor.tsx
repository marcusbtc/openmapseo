"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Window } from "@/features/profile/google-listing-window";
import { refusalKind } from "@/platform/google-business/location-fields";

import { loadProfileAddressAction, loadProfileAttributesAction, previewProfileFieldsAction, saveProfileFieldsAction, type DiffLine, type LoadedAddress, type LoadedAttribute } from "./actions";
import { ChangeReview } from "./edit-window";
import { ADDRESS_LINES_MAX, ADDRESS_PART_MAX, POSTAL_CODE_MAX, type AttributeValue, type EditableField } from "./model";

type AddressForm = { lines: string; sublocality: string; locality: string; administrativeArea: string; postalCode: string; hidden: boolean; keep: string[] };
type AttributeForm = Record<string, AttributeValue>;

type Phase =
  | { kind: "idle"; notice?: string; tone?: "ok" | "warn" }
  | { kind: "address"; loaded: LoadedAddress; form: AddressForm; error?: string }
  | { kind: "attributes"; loaded: LoadedAttribute[]; form: AttributeForm; error?: string }
  | { kind: "review"; input: Record<string, unknown>; back: Exclude<Phase, { kind: "idle" } | { kind: "review" }>; diffs: DiffLine[]; reverification: boolean; error?: string };

const placeKey = (p: { placeName: string; placeId: string | null }) => p.placeId ?? p.placeName;

function addressInput(form: AddressForm, loaded: LoadedAddress): Record<string, unknown> {
  const a = loaded.address;
  const changed = form.lines.trim() !== a.lines.trim() || form.sublocality !== a.sublocality || form.locality !== a.locality || form.administrativeArea !== a.administrativeArea || form.postalCode !== a.postalCode;
  const places = loaded.serviceArea?.places ?? [];
  const removed = places.some((p) => !form.keep.includes(placeKey(p)));
  return {
    ...(changed && !form.hidden ? { address: { addressLines: form.lines, sublocality: form.sublocality, locality: form.locality, administrativeArea: form.administrativeArea, postalCode: form.postalCode } } : {}),
    ...(form.hidden !== loaded.hidden ? { hideAddress: form.hidden } : {}),
    ...(removed ? { keepServiceAreas: form.keep } : {}),
  };
}

function sameAttribute(a: AttributeValue, b: AttributeValue): boolean {
  return JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);
}

function attributesInput(form: AttributeForm, loaded: LoadedAttribute[]): Record<string, unknown> {
  const changes: Record<string, AttributeValue> = {};
  for (const a of loaded) {
    const next = form[a.name] ?? null;
    const empty = next === "" || (Array.isArray(next) && !next.length && !Array.isArray(a.current));
    if (!sameAttribute(empty ? null : next, a.current)) changes[a.name] = empty ? null : next;
  }
  return Object.keys(changes).length ? { attributes: changes } : {};
}

export function LocationEditor({ profileId, businessName, canEdit }: { profileId: string; businessName: string; canEdit: boolean }) {
  const t = useTranslations("app.profileEdit");
  const locale = useLocale();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string, detail?: string | null) => {
    if (code === "recusado" && detail) {
      const kind = refusalKind(detail);
      return [t("errors.refusedBy", { detail }), kind ? t(`refusal.${kind}`) : ""].filter(Boolean).join(" ");
    }
    return t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel");
  };

  const openAddress = () =>
    begin(async () => {
      const loaded = await loadProfileAddressAction(profileId).catch(() => ({ ok: false as const, code: "indisponivel" }));
      if (!loaded.ok) return setPhase({ kind: "idle", notice: errorOf(loaded.code), tone: "warn" });
      setPhase({ kind: "address", loaded, form: { ...loaded.address, hidden: loaded.hidden, keep: (loaded.serviceArea?.places ?? []).map(placeKey) } });
    });

  const openAttributes = () =>
    begin(async () => {
      const loaded = await loadProfileAttributesAction(profileId, locale).catch(() => ({ ok: false as const, code: "indisponivel" }));
      if (!loaded.ok) return setPhase({ kind: "idle", notice: errorOf(loaded.code), tone: "warn" });
      setPhase({ kind: "attributes", loaded: loaded.attributes, form: Object.fromEntries(loaded.attributes.map((a) => [a.name, a.current])) });
    });

  const review = (from: Extract<Phase, { kind: "address" | "attributes" }>, input: Record<string, unknown>) =>
    begin(async () => {
      if (!Object.keys(input).length) return setPhase({ ...from, error: t("errors.nothing") });
      const r = await previewProfileFieldsAction(profileId, input).catch(() => ({ ok: false as const, code: "indisponivel", detail: null }));
      if (!r.ok) return setPhase({ ...from, error: errorOf(r.code, r.detail) });
      setPhase({ kind: "review", input, back: from, diffs: r.diffs, reverification: r.reverification });
    });

  const send = (p: Extract<Phase, { kind: "review" }>) =>
    begin(async () => {
      const r = await saveProfileFieldsAction(profileId, p.input).catch(() => ({ ok: false as const, code: "indisponivel", detail: null, written: [] as EditableField[] }));
      if (!r.ok) {
        const saved = r.written?.length ? ` ${t("partial", { fields: r.written.map((f) => t(`field.${f}`)).join(", ") })}` : "";
        if (r.written?.length) router.refresh();
        return setPhase({ ...p, error: `${errorOf(r.code, r.detail)}${saved}` });
      }
      setPhase({ kind: "idle", notice: [t("saved", { n: r.written.length }), r.protectionUpdated ? t("savedProtected") : ""].filter(Boolean).join(" "), tone: "ok" });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ kind: "idle" });
  };

  return (
    <section className="oml-card fg-card" aria-labelledby="profile-location-title" data-profile="location-edit">
      <div className="oml-row oml-sp">
        <div className="oml-col fg-head">
          <h2 className="oml-h2" id="profile-location-title">
            {t("locationTitle")}
          </h2>
          <p className="oml-s">{t("locationLede")}</p>
        </div>
        {canEdit ? (
          <div className="oml-row">
            <button type="button" className="oml-btn2 oml-sm" onClick={openAddress} disabled={pending} data-profile-edit-open="address">
              {t("editAddress")}
            </button>
            <button type="button" className="oml-btn2 oml-sm" onClick={openAttributes} disabled={pending} data-profile-edit-open="attributes">
              {t("editAttributes")}
            </button>
          </div>
        ) : null}
      </div>
      {!canEdit ? <p className="oml-s">{t("ownerOnly")}</p> : null}
      {pending && phase.kind === "idle" ? (
        <p className="oml-s" role="status">
          {t("loading")}
        </p>
      ) : null}
      {phase.kind === "idle" && phase.notice ? (
        <p className="oml-notice" data-tone={phase.tone} role="status">
          {phase.notice}
        </p>
      ) : null}
      {phase.kind === "address" ? (
        <Window close={close}>
          <AddressFields phase={phase} pending={pending} change={(form) => setPhase({ ...phase, form, error: undefined })} submit={() => review(phase, addressInput(phase.form, phase.loaded))} close={close} />
        </Window>
      ) : null}
      {phase.kind === "attributes" ? (
        <Window close={close}>
          <AttributeFields phase={phase} pending={pending} change={(form) => setPhase({ ...phase, form, error: undefined })} submit={() => review(phase, attributesInput(phase.form, phase.loaded))} close={close} />
        </Window>
      ) : null}
      {phase.kind === "review" ? (
        <Window close={close}>
          <ChangeReview businessName={businessName} diffs={phase.diffs} reverification={phase.reverification} error={phase.error} pending={pending} send={() => send(phase)} back={() => setPhase(phase.back)} />
        </Window>
      ) : null}
    </section>
  );
}

function Actions({ pending, close }: { pending: boolean; close: () => void }) {
  const t = useTranslations("app.profileEdit");
  return (
    <div className="oml-row">
      <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending} data-profile-edit-review-button="">
        {pending ? t("checking") : t("review")}
      </button>
      <button type="button" className="oml-btn2" disabled={pending} onClick={close}>
        {t("cancel")}
      </button>
    </div>
  );
}

function AddressFields({ phase, pending, change, submit, close }: { phase: Extract<Phase, { kind: "address" }>; pending: boolean; change: (form: AddressForm) => void; submit: () => void; close: () => void }) {
  const t = useTranslations("app.profileEdit");
  const id = useId();
  const { form, loaded } = phase;
  const places = loaded.serviceArea?.places ?? [];
  const canHide = places.length > 0;
  const part = (key: "sublocality" | "locality" | "administrativeArea" | "postalCode", label: string, max: number) => (
    <label className="oml-col fg-field">
      <span className="oml-lb">{label}</span>
      <input className="oml-in" value={form[key]} maxLength={max} disabled={form.hidden} onChange={(e) => change({ ...form, [key]: e.target.value })} autoComplete="off" data-profile-edit-field={key} />
    </label>
  );
  return (
    <form
      className="oml-col fg-board"
      data-profile-edit-form="address"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("addressFormTitle")}
      </h3>
      <p className="oml-notice" data-tone="warn" data-profile-edit-warning="address">
        {t("addressWarning")}
      </p>
      {loaded.pending.length ? <p className="oml-s">{t("pendingOnGoogle", { fields: t("field.address") })}</p> : null}
      {canHide ? (
        <label className="oml-row pe-check">
          <input type="checkbox" checked={form.hidden} onChange={(e) => change({ ...form, hidden: e.target.checked })} data-profile-edit-field="hide-address" />
          <span>{t("hideAddress")}</span>
        </label>
      ) : null}
      {form.hidden ? <p className="oml-s">{t("hiddenHint")}</p> : null}
      <label className="oml-col fg-field">
        <span className="oml-lb">{t("street")}</span>
        <textarea className="oml-in" rows={2} value={form.lines} disabled={form.hidden} maxLength={ADDRESS_LINES_MAX * (ADDRESS_PART_MAX + 1)} onChange={(e) => change({ ...form, lines: e.target.value })} aria-describedby={`${id}-street`} data-profile-edit-field="street" />
        <span className="oml-hint" id={`${id}-street`}>
          {t("streetHint")}
        </span>
      </label>
      <div className="oml-g2">
        {part("sublocality", t("district"), ADDRESS_PART_MAX)}
        {part("locality", t("city"), ADDRESS_PART_MAX)}
        {part("administrativeArea", t("state"), ADDRESS_PART_MAX)}
        {part("postalCode", t("postalCode"), POSTAL_CODE_MAX)}
      </div>
      {loaded.address.regionCode ? <p className="oml-s">{t("country", { code: loaded.address.regionCode })}</p> : null}
      <fieldset className="oml-col fg-field pe-fieldset">
        <legend className="oml-lb">{t("serviceAreas")}</legend>
        {places.length ? (
          <ul className="oml-col pe-results">
            {places.map((p) => {
              const key = placeKey(p);
              return (
                <li key={key} className="pe-result">
                  <label className="oml-row pe-check">
                    <input type="checkbox" checked={form.keep.includes(key)} onChange={(e) => change({ ...form, keep: e.target.checked ? [...form.keep, key] : form.keep.filter((k) => k !== key) })} data-profile-edit-field="service-area" />
                    <span>{p.placeName}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="oml-s">{t("noServiceAreas")}</p>
        )}
        <p className="oml-hint">{t("serviceAreasHint")}</p>
      </fieldset>
      {phase.error ? (
        <p className="oml-p oml-bad" role="alert">
          {phase.error}
        </p>
      ) : null}
      <Actions pending={pending} close={close} />
    </form>
  );
}

function AttributeFields({ phase, pending, change, submit, close }: { phase: Extract<Phase, { kind: "attributes" }>; pending: boolean; change: (form: AttributeForm) => void; submit: () => void; close: () => void }) {
  const t = useTranslations("app.profileEdit");
  const { form, loaded } = phase;
  const groups = [...new Set(loaded.map((a) => a.group))];
  const set = (name: string, value: AttributeValue) => change({ ...form, [name]: value });
  return (
    <form
      className="oml-col fg-board"
      data-profile-edit-form="attributes"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("attributesFormTitle")}
      </h3>
      <p className="oml-s">{t("attributesHint")}</p>
      {!loaded.length ? <p className="oml-s">{t("noAttributes")}</p> : null}
      {groups.map((group) => (
        <fieldset key={group || "other"} className="oml-col fg-field pe-fieldset">
          <legend className="oml-lb">{group || t("otherAttributes")}</legend>
          {loaded
            .filter((a) => a.group === group)
            .map((a) => (
              <AttributeField key={a.name} a={a} value={form[a.name] ?? null} set={(v) => set(a.name, v)} />
            ))}
        </fieldset>
      ))}
      {phase.error ? (
        <p className="oml-p oml-bad" role="alert">
          {phase.error}
        </p>
      ) : null}
      <Actions pending={pending} close={close} />
    </form>
  );
}

function AttributeField({ a, value, set }: { a: LoadedAttribute; value: AttributeValue; set: (v: AttributeValue) => void }) {
  const t = useTranslations("app.profileEdit");
  if (a.valueType === "BOOL") {
    return (
      <label className="oml-row oml-sp pe-result">
        <span>{a.label}</span>
        <select className="oml-in pe-select" value={value === true ? "yes" : value === false ? "no" : ""} onChange={(e) => set(e.target.value === "yes" ? true : e.target.value === "no" ? false : null)}>
          <option value="">{t("notSet")}</option>
          <option value="yes">{t("yes")}</option>
          <option value="no">{t("no")}</option>
        </select>
      </label>
    );
  }
  if (a.valueType === "ENUM") {
    return (
      <label className="oml-row oml-sp pe-result">
        <span>{a.label}</span>
        <select className="oml-in pe-select" value={typeof value === "string" ? value : ""} onChange={(e) => set(e.target.value || null)}>
          <option value="">{t("notSet")}</option>
          {a.choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (a.valueType === "URL") {
    return (
      <label className="oml-col pe-result">
        <span>{a.label}</span>
        <input className="oml-in" type="text" inputMode="url" value={typeof value === "string" ? value : ""} maxLength={2000} onChange={(e) => set(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
    );
  }
  const chosen = Array.isArray(value) ? value : [];
  return (
    <div className="oml-col pe-result">
      <span>{a.label}</span>
      {a.choices.map((c) => (
        <label key={c.value} className="oml-row pe-check">
          <input type="checkbox" checked={chosen.includes(c.value)} onChange={(e) => set(e.target.checked ? [...chosen, c.value] : chosen.filter((x) => x !== c.value))} />
          <span>{c.label}</span>
        </label>
      ))}
    </div>
  );
}
