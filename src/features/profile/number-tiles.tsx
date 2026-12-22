import { CheckCircle2, Star } from "lucide-react";
import type { Card } from "@/features/gbp/card";
import type { Translate } from "@/features/health/types";
import { LatestReading } from "@/features/profile/card";

export function NumberTiles({ card, t, locale }: { card: Card; t: Translate; locale: string }) {
  const filled = card.leitura?.count ?? card.count;
  const filledTotal = filled.ok + filled.parcial + filled.falta;

  return (
    <div className="oml-g4">
      {card.nota ? (
        <section className="oml-tile" aria-labelledby="perfil-nota-titulo" data-profile="rating">
          <div className="oml-tile-head">
            <h2 className="oml-s profile-tile-title" id="perfil-nota-titulo">
              {t("rowRating")}
            </h2>
            <span className="oml-tile-icon" aria-hidden="true">
              <Star size={15} strokeWidth={1.8} />
            </span>
          </div>
          <p className="oml-num profile-num">
            <strong>{card.nota.valor.valor.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
          </p>
          <p className="oml-s">{t("reviewsCount", { n: card.nota.valor.total })}</p>
        </section>
      ) : null}
      <LatestReading cartao={card} t={t} locale={locale} />
      <section className="oml-tile" aria-labelledby="perfil-preenchido-titulo" data-profile="filled">
        <div className="oml-tile-head">
          <h2 className="oml-s profile-tile-title" id="perfil-preenchido-titulo">
            {t("tileFilled")}
          </h2>
          <span className="oml-tile-icon" aria-hidden="true">
            <CheckCircle2 size={15} strokeWidth={1.8} />
          </span>
        </div>
        <p className="oml-num profile-num">
          <strong>{t("filledValue", { ok: filled.ok, total: filledTotal })}</strong>
        </p>
        <p className="oml-s">{t("filledOpen", { n: filled.parcial + filled.falta })}</p>
      </section>
    </div>
  );
}
