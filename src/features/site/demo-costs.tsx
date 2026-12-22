import { getTranslations } from "next-intl/server";

import { DiscountNote, GridDiscountNote } from "@/features/billing/discount-note";
import { withRegular } from "@/features/billing/discount-texts";
import { listPrice, regularPrice, type PriceItem } from "@/features/gbp/prices";
import { gridListCost, levelRate } from "@/features/grid/model";

export async function DemoCosts() {
  const p = await getTranslations("demo.page");
  const fullGrid = gridListCost("standard", 7 * 7);
  const discountText = (await getTranslations("discount")) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const costCell = (item: PriceItem) => withRegular(discountText, String(listPrice(item)), listPrice(item), regularPrice(item));
  const costs = [
    { id: "read", creditos: costCell("conectar") },
    { id: "quick", creditos: costCell("preAnaliseRapida") },
    { id: "full", creditos: costCell("preAnaliseCompleta") },
    { id: "categories", creditos: costCell("categoriasPalavra") },
    { id: "grid", creditos: p("costs.gridCredits", levelRate("standard")) },
    { id: "reviews", creditos: costCell("avaliacoesPor100") },
    { id: "draft", creditos: costCell("rascunhoIaNossa") },
    { id: "health", creditos: costCell("saude") },
    { id: "posts", creditos: costCell("posts") },
  ];
  return (
    <section className="card">
      <h3 className="h3">{p("costsTitle")}</h3>
      <DiscountNote className="p" />
      <GridDiscountNote className="s" />
      <div className="table-scroll">
        <table className="t">
          <thead>
            <tr>
              <th scope="col">{p("costs.function")}</th>
              <th scope="col">{p("costs.credits")}</th>
              <th scope="col">{p("costs.get")}</th>
            </tr>
          </thead>
          <tbody>
            {costs.map((row) => (
              <tr key={row.id}>
                <td>{p(`costs.${row.id}`)}</td>
                <td className="m">{row.creditos}</td>
                <td className="s">{p(`costs.${row.id}Get`, { grid: fullGrid })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
