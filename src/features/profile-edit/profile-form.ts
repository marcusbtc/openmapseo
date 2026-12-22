import type { LoadedFields } from "./actions";
import type { CategoryRef } from "./model";

export type Form = { title: string; phone: string; website: string; primary: CategoryRef | null; additional: CategoryRef[] };

export function inputOf(form: Form, loaded: LoadedFields) {
  const sameCategories = form.primary?.name === loaded.primary?.name && form.additional.map((c) => c.name).join("|") === loaded.additional.map((c) => c.name).join("|");
  return {
    title: form.title,
    phone: form.phone,
    website: form.website,
    ...(sameCategories || !form.primary ? {} : { primaryCategory: form.primary, additionalCategories: form.additional }),
  };
}
