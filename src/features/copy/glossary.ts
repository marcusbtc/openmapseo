import type { PriceRowId } from "@/features/billing/price-table";
import type { FeatureSlug } from "@/features/site/resources";

export type Locale = "en" | "pt-BR" | "es";

export const LOCALES: readonly Locale[] = ["en", "pt-BR", "es"];

export type Entry = {
  app: string;
  page?: FeatureSlug;
  prices?: readonly PriceRowId[];
  avoid?: Partial<Record<Locale, readonly string[]>>;
};

export const GLOSSARY = {
  preAnalysis: { app: "app.nav.pre", page: "pre-analysis", prices: ["quick", "full"] },
  leads: { app: "app.nav.leads", page: "leads", prices: ["leads"] },
  categories: { app: "app.nav.categories", page: "categories", prices: ["categories"] },
  reviews: { app: "app.nav.reviews", page: "reviews" },
  reviewsOfAllProfiles: {
    app: "app.reviewsInbox.title",
    page: "review-inbox",
    avoid: { en: ["review inbox"], "pt-BR": ["caixa de avaliações"], es: ["bandeja de reseñas"] },
  },
  reviewAnalysis: { app: "app.alvo.reviewsTitle", prices: ["reviews"] },
  reviewThemes: { app: "app.reviewThemes.title", prices: ["reviewThemes", "competitorThemes"] },
  reviewCard: { app: "app.alvo.cardTitle", prices: ["card"], avoid: { "pt-BR": ["cartão de avaliação"] } },
  grid: { app: "app.nav.grid", page: "grid", prices: ["point", "pointPremium", "pointUltra"] },
  campaigns: { app: "app.nav.campaigns", page: "campaigns" },
  keywords: {
    app: "app.nav.keywords",
    page: "keywords",
    prices: ["keywords"],
    avoid: { en: ["keyword research"], "pt-BR": ["pesquisa de palavras-chave"], es: ["investigación de palabras clave"] },
  },
  health: { app: "app.nav.health", page: "health", prices: ["health"] },
  profileProtection: { app: "app.nav.protection", page: "profile-protection", prices: ["protection", "protectionAuto"] },
  competitors: { app: "app.nav.competitors", page: "competitors", prices: ["competitors"] },
  citations: { app: "app.nav.citations", page: "citations", prices: ["citations"] },
  clientReports: { app: "app.nav.clientReports", page: "reports" },
  alerts: { app: "app.nav.alerts", page: "alerts" },
  posts: { app: "app.nav.calendar", page: "posts", avoid: { en: ["AI posts"] } },
  postsAnalysis: { app: "app.nav.posts", prices: ["posts"] },
  aiVisibility: { app: "app.nav.groupAI", page: "ai-visibility", prices: ["aiClaude", "aiPerplexity"] },
  aiOverview: { app: "app.nav.aiOverview", prices: ["aiOverview"] },
  aiPrompts: { app: "app.aiPrompts.title", prices: ["aiPrompts"] },
  domain: { app: "app.nav.domain", prices: ["domain"] },
  googleRankings: { app: "app.nav.rankings", prices: ["organic"] },
  extension: { app: "app.telas.account.extension", page: "extension" },
  apiAndMcp: { app: "app.telas.connections.tabApi", page: "mcp" },
  whatsapp: { app: "app.telas.integrations.whatsapp.name", page: "whatsapp" },
  credits: { app: "app.credits.colCredits", page: "credits" },
  madeWith: {
    app: "app.marca.poweredBy",
    avoid: { en: ["Open Map SEO credit"], "pt-BR": ["crédito do Open Map SEO"], es: ["crédito de Open Map SEO"] },
  },
} as const satisfies Record<string, Entry>;

export const SAMPLE_SCREEN: Readonly<Record<string, string>> = {
  "site.home.panel.menuDashboard": "app.nav.home",
  "site.home.panel.menuGrid": "app.nav.grid",
  "site.home.panel.menuCompetitors": "app.nav.competitors",
  "site.home.panel.menuKeywords": "app.nav.keywords",
  "site.home.panel.menuHealth": "app.nav.health",
  "site.home.panel.menuReviews": "app.nav.reviews",
  "site.home.panel.menuPosts": "app.nav.calendar",
  "site.home.panel.menuLeads": "app.nav.leads",
  "site.home.panel.menuCategories": "app.nav.categories",
  "site.home.panel.health": "app.nav.health",
  "site.home.panel.top3": "app.grid.colTop3",
  "site.home.panel.run": "app.grid.run",
};

export const GRID_POINT = {
  app: "app.grid.top3Count",
  word: { en: "pins", "pt-BR": "pontos", es: "puntos" },
  avoid: { en: /\bpoints?\b/i, "pt-BR": /\bpinos?\b/i, es: /\bpin(es)?\b/i },
  siteCopy: /^site\.(items\.(grid|campaigns)\.|costs\.point|home\.(lede|step2|statementBody|figGrid|panel\.))/,
} as const satisfies {
  app: string;
  word: Record<Locale, string>;
  avoid: Record<Locale, RegExp>;
  siteCopy: RegExp;
};
