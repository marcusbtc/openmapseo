import type { Target } from "./world";

const { runAiGridAction, scheduleAiGridAction } = await import("@/features/ai-grid/actions");
const { verifyAiOverviewAction } = await import("@/features/ai-overview/actions");
const { deleteAiScheduleAction, saveAiScheduleAction, setAiScheduleActiveAction } = await import("@/features/ai-overview/schedule-actions");
const { savePromptsAction } = await import("@/features/ai-prompts/actions");
const { deleteCampaignAction, saveCampaignAction, setCampaignActiveAction } = await import("@/features/campaigns/actions");
const { verifyCitationsAction } = await import("@/features/citations/actions");
const { searchCompetitorsAction, searchGapAction } = await import("@/features/competitors/actions");
const { analyzeDomainAction } = await import("@/features/domain/actions");
const { runGridAction } = await import("@/features/grid/actions");
const { createGridLink } = await import("@/features/grid/share/share-actions");
const { readHealthAction } = await import("@/features/health/actions");
const { createKeywordListAction, deleteKeywordListAction, updateKeywordListAction } = await import("@/features/keyword-lists/actions");
const { removeOffer, saveOffer } = await import("@/features/offers/actions");
const { saveProductAction } = await import("@/features/offers/products/actions");
const { trackRankAction } = await import("@/features/organic-rank/actions");
const { changePostAction } = await import("@/features/posts/actions");
const { saveProfileBrandAction } = await import("@/features/profile-brand/actions");
const { saveSchedule } = await import("@/features/reports/actions");
const { saveTrackingAction } = await import("@/features/tracking/actions");

type Ask = { needs: "escrever" | "gerirConta"; run: (target: Target, key: string) => Promise<unknown> };

const PLACE = { latitude: 30.27, longitude: -97.74 };
const GRID = { prompt: "best bakery", engines: ["google"], size: 3, spacing: 1000 };
const SCHEDULE = { searches: ["bakery near me"], engines: ["google"], country: "US", frequency: "monthly", weekday: 2, hour: 10, timeZone: "UTC" };
const CAMPAIGN = { keywords: "bakery\ncroissant", size: 3, spacingKm: 1, level: "standard", frequency: "weekly", weekday: 1, hour: 9, timeZone: "UTC", language: "en" };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const ASKS = {
  "track health": { needs: "gerirConta", run: ({ id }) => saveTrackingAction({ profileId: id, tipo: "saude", frequencia: "semanal" }) },
  "read health": { needs: "escrever", run: ({ id }, key) => readHealthAction(id, key) },
  "check citations": { needs: "escrever", run: ({ id }, key) => verifyCitationsAction(id, key) },
  "track rankings": { needs: "escrever", run: ({ id }, key) => trackRankAction({ perfilId: id, palavras: ["bakery"], pais: "US", dispositivo: "desktop", chave: key, confirmedCost: 0 }) },
  "check AI answers": { needs: "escrever", run: ({ id }, key) => verifyAiOverviewAction({ profileId: id, buscas: ["bakery"], motores: ["google"], pais: "US", chave: key, confirmedCost: 0 }) },
  "run an AI grid": { needs: "escrever", run: ({ id }, key) => runAiGridAction({ profileId: id, ...GRID, country: "US", key, confirmedCost: 0, center: PLACE }) },
  "schedule an AI grid": { needs: "escrever", run: ({ id }) => scheduleAiGridAction(id, GRID) },
  "save the AI schedule": { needs: "escrever", run: ({ id }) => saveAiScheduleAction(id, SCHEDULE) },
  "pause the AI schedule": { needs: "escrever", run: ({ id }) => setAiScheduleActiveAction(id, false) },
  "save AI prompts": { needs: "escrever", run: ({ id }) => savePromptsAction(id, ["Who bakes the best bread?"]) },
  "run a rank grid": { needs: "escrever", run: ({ id }, key) => runGridAction({ profileId: id, palavra: "bakery", tamanho: 3, chave: key, level: "premium", center: PLACE }) },
  "share a rank grid": { needs: "escrever", run: ({ grid }) => createGridLink(grid) },
  "compare keywords": { needs: "escrever", run: ({ id, rival }, key) => searchGapAction(id, rival, key) },
  "search competitors": { needs: "escrever", run: ({ id }, key) => searchCompetitorsAction(id, key) },
  "analyze a domain": { needs: "escrever", run: ({ id, mark }, key) => analyzeDomainAction(id, `${mark}.example.com`, "US", key) },
  "schedule reports": { needs: "escrever", run: ({ id }) => saveSchedule(null, form({ perfilId: id, ativo: "on", emails: "client@example.com", dia: "3", idioma: "en" })) },
  "create a campaign": { needs: "gerirConta", run: ({ id }) => saveCampaignAction({ ...CAMPAIGN, profileId: id }) },
  "edit a campaign": { needs: "gerirConta", run: ({ id, campaign }) => saveCampaignAction({ ...CAMPAIGN, id: campaign, profileId: id }) },
  "pause a campaign": { needs: "gerirConta", run: ({ campaign }) => setCampaignActiveAction(campaign, false) },
  "create a keyword list": { needs: "escrever", run: ({ id }) => createKeywordListAction({ name: "Breads", profileId: id, paste: "sourdough" }) },
  "add to a keyword list": { needs: "escrever", run: ({ list }) => updateKeywordListAction(list, { paste: "sourdough" }) },
  "add a service": { needs: "escrever", run: ({ id }) => saveOffer(id, "services", null, { name: "Delivery", description: "", price: "3" }) },
  "edit a product": { needs: "escrever", run: ({ id, offer }) => saveProductAction(id, offer, form({ name: "Bread", description: "Warm", price: "4" })) },
  "create a post": { needs: "escrever", run: ({ id }, key) => changePostAction({ tipo: "criar", id: key, postType: "novidade", titulo: "Bread", texto: "Fresh bread every morning.", dia: "2027-03-11", cta: { tipo: "nenhum" }, profileId: id }) },
  "edit a post": { needs: "escrever", run: ({ post }) => changePostAction({ tipo: "editar", id: post, titulo: "New title" }) },
  "save the brand": { needs: "gerirConta", run: ({ id }) => saveProfileBrandAction(id, form({ color: "#1F6E8C", accent: "" })) },
  "delete the AI schedule": { needs: "escrever", run: ({ id }) => deleteAiScheduleAction(id) },
  "delete a campaign": { needs: "gerirConta", run: ({ campaign }) => deleteCampaignAction(campaign) },
  "delete a keyword list": { needs: "escrever", run: ({ list }) => deleteKeywordListAction(list) },
  "remove a product": { needs: "escrever", run: ({ id, offer }) => removeOffer(id, "products", offer) },
  "delete a post": { needs: "escrever", run: ({ post }) => changePostAction({ tipo: "apagar", id: post }) },
} satisfies Record<string, Ask>;

export const EVERY_ASK: ReadonlyArray<[name: string, ask: Ask]> = Object.entries(ASKS);
