import { useTranslations } from "next-intl";

import type { ProductError } from "./actions";

export function ProductProblem({ error }: { error: ProductError | null }) {
  const t = useTranslations("app.ofertas.products.photoErrors");
  const common = useTranslations("app.ofertas.erros");
  if (!error) return null;
  const photo = error === "foto_tipo" || error === "foto_tamanho" || error === "foto_pequena" || error === "foto_falhou";
  return (
    <p className="oml-notice" data-tone="bad" role="alert">
      {photo ? t(error) : common(error)}
    </p>
  );
}
