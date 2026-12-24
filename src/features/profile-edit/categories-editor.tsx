"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { findProfileCategoryAction } from "./actions";
import { CategoryPicker } from "./category-picker";
import { EditWindow } from "./edit-window";
import { categoryLabel } from "./live-categories";
import { ADDITIONAL_CATEGORIES_MAX } from "./model";
import { useProfileEdit } from "./use-profile-edit";

export type CategoriesEdit = ReturnType<typeof useCategoriesEdit>;

export function useCategoriesEdit(profileId: string) {
  const t = useTranslations("app.profileCategories");
  const locale = useLocale();
  const edit = useProfileEdit(profileId);
  const [asked, setAsked] = useState<string | null>(null);

  const open = () => {
    setAsked(null);
    edit.open();
  };

  const add = (name: string) => {
    setAsked(name);
    edit.open(async (loaded, form) => {
      const found = await findProfileCategoryAction(profileId, name, loaded.regionCode, locale).catch(() => ({ ok: false as const }));
      if (!found.ok) return { form, term: name };
      const category = found.category;
      if (!category) return { form, term: name, note: t("noteNotFound", { name }) };
      const label = categoryLabel(category);
      if ([form.primary, ...form.additional].some((c) => c?.name === category.name)) return { form, note: t("noteAlready", { name: label }) };
      if (form.additional.length >= ADDITIONAL_CATEGORIES_MAX) return { form, term: label, note: t("noteFull", { name: label, max: ADDITIONAL_CATEGORIES_MAX }) };
      return { form: { ...form, additional: [...form.additional, category] }, note: t("noteAdded", { name: label }) };
    });
  };

  const opening = edit.pending && edit.phase.kind === "idle";
  return { edit, open, add, opening, adding: opening ? asked : null };
}

export function CategoriesWindow({ profileId, businessName, edit }: { profileId: string; businessName: string; edit: CategoriesEdit["edit"] }) {
  const t = useTranslations("app.profileCategories");
  const locale = useLocale();
  const id = useId();
  return (
    <EditWindow edit={edit} title={t("formTitle")} businessName={businessName}>
      {({ form, loaded, term, change }) => <CategoryPicker id={id} form={form} loaded={loaded} locale={locale} profileId={profileId} firstTerm={term} change={change} />}
    </EditWindow>
  );
}
