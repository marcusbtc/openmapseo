"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import type { GoogleCategory } from "@/platform/google-business/location-fields-api";
import { useWork } from "@/ui/state/use-work";

import { searchProfileCategoriesAction, type LoadedFields } from "./actions";
import { categoryLabel } from "./live-categories";
import { ADDITIONAL_CATEGORIES_MAX } from "./model";
import type { Form } from "./profile-form";

export function CategoryPicker({
  id,
  form,
  loaded,
  locale,
  profileId,
  firstTerm,
  change,
}: {
  id: string;
  form: Form;
  loaded: LoadedFields;
  locale: string;
  profileId: string;
  firstTerm: string;
  change: (form: Form) => void;
}) {
  const t = useTranslations("app.profileEdit");
  const [term, setTerm] = useState(firstTerm);
  const [found, setFound] = useState<GoogleCategory[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, startSearch] = useWork();
  const chosen = new Set([form.primary?.name, ...form.additional.map((c) => c.name)]);

  useEffect(() => {
    const wanted = term.trim();
    if (wanted.length < 2) return;
    const timer = setTimeout(() => {
      startSearch(async () => {
        const r = await searchProfileCategoriesAction(profileId, wanted, loaded.regionCode, locale).catch(() => ({ ok: false as const, code: "indisponivel" }));
        if (!r.ok) {
          setSearchError(t.has(`errors.${r.code}`) ? t(`errors.${r.code}`) : t("errors.indisponivel"));
          setFound(null);
          return;
        }
        setSearchError(null);
        setFound(r.categories);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [term, profileId, loaded.regionCode, locale, t, startSearch]);

  const pick = (c: GoogleCategory, asPrimary: boolean) => {
    const ref = { name: c.name, displayName: c.displayName };
    if (asPrimary) {
      const old = form.primary;
      const rest = form.additional.filter((x) => x.name !== c.name);
      change({ ...form, primary: ref, additional: old && old.name !== c.name && rest.length < ADDITIONAL_CATEGORIES_MAX ? [...rest, old] : rest });
    } else if (form.additional.length < ADDITIONAL_CATEGORIES_MAX) {
      change({ ...form, additional: [...form.additional, ref] });
    }
    setTerm("");
    setFound(null);
  };

  return (
    <fieldset className="oml-col fg-field pe-fieldset">
      <legend className="oml-lb">{t("categories")}</legend>
      <p className="oml-k">{t("primaryCategory")}</p>
      {form.primary ? (
        <ul className="profile-chips">
          <li className="oml-chip profile-chip" data-tone="ok">
            {categoryLabel(form.primary)}
          </li>
        </ul>
      ) : (
        <p className="oml-s">{t("empty")}</p>
      )}
      <p className="oml-k">{t("additionalCategories")}</p>
      {form.additional.length ? (
        <ul className="profile-chips">
          {form.additional.map((c) => (
            <li key={c.name} className="oml-chip profile-chip">
              {categoryLabel(c)}
              <button type="button" className="oml-btn3 oml-sm" aria-label={t("removeCategory", { name: categoryLabel(c) })} onClick={() => change({ ...form, additional: form.additional.filter((x) => x.name !== c.name) })}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-s">{t("empty")}</p>
      )}
      <label className="oml-col fg-field">
        <span className="oml-lb">{t("categorySearch")}</span>
        <input className="oml-in" type="search" value={term} onChange={(e) => setTerm(e.target.value)} aria-describedby={`${id}-cat`} autoComplete="off" data-profile-edit-field="category-search" />
        <span className="oml-hint" id={`${id}-cat`} aria-live="polite">
          {searching ? t("categorySearching") : searchError ? searchError : found && !found.length ? t("categoryNone") : t("categorySearchHint")}
        </span>
      </label>
      {found && found.length ? (
        <ul className="pe-results" data-profile-edit-results="">
          {found.map((c) => (
            <li key={c.name} className="oml-row oml-sp pe-result">
              <span>{c.displayName}</span>
              <span className="oml-row">
                <button type="button" className="oml-btn3 oml-sm" disabled={form.primary?.name === c.name} onClick={() => pick(c, true)}>
                  {t("setPrimary")}
                </button>
                <button type="button" className="oml-btn3 oml-sm" disabled={chosen.has(c.name) || form.additional.length >= ADDITIONAL_CATEGORIES_MAX} onClick={() => pick(c, false)}>
                  {t("addCategory")}
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
