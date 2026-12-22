import { MousePointer2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { PinBrand } from "@/demo/components/brand";
import { sampleGridStats } from "@/demo/grid";
import { SAMPLE_HEALTH_SCORE, healthCount } from "@/demo/health";
import { top3Percent } from "@/features/grid/model";
import { HOME_MENU } from "@/features/site/home-content";
import { Pins } from "@/features/site/pins";

function Kpi({ rotulo, valor, nota, sobe = false }: { rotulo: string; valor: string; nota: string; sobe?: boolean }) {
  return (
    <div className="home-panel-kpi">
      <span>{rotulo}</span>
      <span>{valor}</span>
      <span data-up={sobe ? "true" : "false"}>{nota}</span>
    </div>
  );
}

export async function HomePanel() {
  const t = await getTranslations("site.home");
  const locale = await getLocale();
  const number = (value: number, houses = 0) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: houses, maximumFractionDigits: houses }).format(value);
  const stats = sampleGridStats();
  return (
    <figure className="home-panel" role="img" aria-label={t("panel.label")}>
      <div className="home-panel-inner">
        <div className="home-panel-side">
          <span className="home-panel-brand">
            <PinBrand id="painel" tamanho={18} />
            Open Map SEO
          </span>
          <span className="home-panel-profiles">
            <span>{t("panel.business")}</span>
            <span>{t("panel.businessPlace")}</span>
          </span>
          {HOME_MENU.map((item, index) => (
            <span key={item} className="home-panel-item" data-active={index === 0 ? "true" : "false"}>
              {t(`panel.${item}`)}
            </span>
          ))}
        </div>
        <div className="home-panel-content">
          <div className="home-panel-greeting">
            <div>
              <span>{t("panel.gridMeta", { points: stats.points })}</span>
              <span>{t("panel.gridKeyword")}</span>
            </div>
            <span className="home-panel-tools">
              <span className="home-panel-data">{t("panel.date")}</span>
              <span className="home-panel-run">
                {t("panel.run")}
                <MousePointer2 className="home-panel-cursor" size={20} aria-hidden="true" />
              </span>
            </span>
          </div>
          <div className="home-panel-charts">
            <div className="home-panel-box home-panel-map">
              <Pins voce={t("panel.you")} rotulo={t("panel.gridTitle")} />
            </div>
            <div className="home-panel-kpis">
              <Kpi rotulo={t("panel.rank")} valor={number(stats.average, 1)} nota={t("panel.rankNote", { points: stats.points })} />
              <Kpi rotulo={t("panel.top3")} valor={t("panel.top3Value", { n: stats.inTop3, total: stats.points })} nota={t("panel.top3Note", { percent: top3Percent(stats.inTop3, stats.points) })} />
              <Kpi rotulo={t("panel.health")} valor={t("panel.healthValue", { score: SAMPLE_HEALTH_SCORE })} nota={t("panel.healthNote", { open: healthCount().open })} />
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
