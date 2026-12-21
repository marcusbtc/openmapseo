import { fill } from "@/features/grid/fill-text";
import { GridPlan } from "@/features/grid/grid-plan";
import type { GridTexts } from "@/features/grid/grid-screen";
import { oddSize } from "@/features/grid/model";
import type { PlanTexts } from "@/features/grid/plan";
import { RunGrid, type RunGridProps } from "@/features/grid/run-grid";
import type { GridReadingView, PreviewPlace } from "@/features/grid/store";

type ScanPlan = { texts: GridTexts; planTexts: PlanTexts; lang: string; name: string; place: PreviewPlace; run: RunGridProps; formKey: string };

export function FirstScan({ texts, planTexts, lang, name, place, run, formKey }: ScanPlan) {
  const noScan = fill(texts.noScan, { name });
  return place.position ? (
    <div data-grid="no-reading">
      <GridPlan key={formKey} center={place.position} texts={planTexts} lede={noScan} name={name} address={place.address} city={place.city} source={place.position.source} lang={lang} run={run} />
    </div>
  ) : (
    <section className="oml-empty" data-grid="no-reading">
      <p className="oml-p">{noScan}</p>
      <p className="oml-s" data-grid="no-map">
        {texts.planNoMap}
      </p>
      <RunGrid key={formKey} {...run} />
    </section>
  );
}

export function NextScan({ texts, planTexts, lang, name, place, run, formKey, leitura }: ScanPlan & { leitura: GridReadingView }) {
  const nextCenter = place.position ?? { ...leitura.center, source: "exact" as const };
  const samePlan = run.tamanho === oddSize(leitura.tamanho);
  return (
    <section id="gr-next" className="oml-card gr-next" aria-labelledby="gr-next-title" data-grid="next">
      <div className="gr-who-head">
        <h2 id="gr-next-title" className="oml-h2">
          {texts.nextTitle}
        </h2>
        <p className="oml-s">{texts.nextLede}</p>
      </div>
      <GridPlan
        key={formKey}
        center={nextCenter}
        texts={planTexts}
        name={name}
        address={place.address}
        city={place.city}
        source={nextCenter.source}
        lang={lang}
        pins={samePlan ? leitura.pins : null}
        gridCenter={leitura.gridCenter}
        run={run}
      />
    </section>
  );
}
