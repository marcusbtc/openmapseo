import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const GLOSSARY = "launch/copy-pass/glossary.md";

type Tree = { [key: string]: string | Tree };
type Locale = "en" | "pt-BR" | "es";
const LOCALES: Locale[] = ["en", "pt-BR", "es"];
const EXTENSION_FOLDER: Record<Locale, string> = { en: "en", "pt-BR": "pt_BR", es: "es" };

function flatten(tree: Tree, prefix = ""): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string" ? [[path, value] as [string, string]] : flatten(value, path);
  });
}

function appTexts(locale: Locale): Map<string, string> {
  return new Map(flatten(JSON.parse(read(`messages/${locale}.json`)) as Tree));
}

function extensionTexts(locale: Locale): Map<string, string> {
  const raw = JSON.parse(read(`extension/_locales/${EXTENSION_FOLDER[locale]}/messages.json`)) as Record<string, { message: string }>;
  return new Map(Object.entries(raw).map(([key, value]) => [`extension.${key}`, value.message]));
}

const TEXTS = Object.fromEntries(LOCALES.map((locale) => [locale, new Map([...appTexts(locale), ...extensionTexts(locale)])])) as Record<Locale, Map<string, string>>;

function text(locale: Locale, key: string): string {
  const value = TEXTS[locale].get(key);
  assert.ok(value !== undefined, `${key} is missing in ${locale}: add it to messages/${locale}.json with the same key as messages/en.json`);
  return value;
}

function withoutPlaceholders(value: string): string {
  let current = value;
  for (let previous = ""; previous !== current; ) {
    previous = current;
    current = current.replace(/\{[^{}]*\}/g, "");
  }
  return current;
}

type Screen = { h1: string; sources: string[]; mustContain: string[] };

const SCREENS: Record<string, Screen> = {
  "/app": { h1: "app.home.newTitle", sources: ["src/app/app/page.tsx", "src/features/home/get-started.tsx"], mustContain: ['t("newTitle")'] },
  "/app/locations": { h1: "app.locais.title", sources: ["src/app/app/locations/page.tsx"], mustContain: ['"app.locais"', 't("title")'] },
  "/app/profile": { h1: "app.profile.title", sources: ["src/app/app/profile/page.tsx"], mustContain: ['"app.profile"', 't("title")'] },
  "/app/profile-protection": { h1: "app.protection.title", sources: ["src/app/app/profile-protection/page.tsx", "src/features/profile-protection/screen.tsx"], mustContain: ['"app.protection"', 't("title")'] },
  "/app/products": { h1: "app.ofertas.products.title", sources: ["src/app/app/products/page.tsx", "src/features/offers/offers-screen.tsx"], mustContain: ['tipo="products"', "`app.ofertas.${tipo}`", 'tt("title")'] },
  "/app/services": { h1: "app.ofertas.services.title", sources: ["src/app/app/services/page.tsx", "src/features/offers/offers-screen.tsx"], mustContain: ['tipo="services"', "`app.ofertas.${tipo}`", 'tt("title")'] },
  "/app/categories": { h1: "app.categoriasTela.title", sources: ["src/app/app/categories/page.tsx"], mustContain: ['"app.categoriasTela"', 'tc("title")'] },
  "/app/insights": { h1: "app.insightsPerfil.title", sources: ["src/app/app/insights/page.tsx"], mustContain: ['"app.insightsPerfil"', 't("title")'] },
  "/app/pre-analysis": { h1: "app.pre.title", sources: ["src/app/app/pre-analysis/page.tsx"], mustContain: ['"app.pre"', 't("title")'] },
  "/app/leads": { h1: "app.leads.title", sources: ["src/app/app/leads/page.tsx"], mustContain: ['"app.leads"', 't("title")'] },
  "/app/grid": { h1: "app.grid.title", sources: ["src/app/app/grid/page.tsx", "src/features/grid/grid-screen.tsx"], mustContain: ['"app.grid"', "texts.title"] },
  "/app/campaigns": { h1: "app.campaigns.title", sources: ["src/app/app/campaigns/page.tsx", "src/features/campaigns/campaigns-screen.tsx"], mustContain: ['"app.campaigns"', 't("title")'] },
  "/app/competitors": { h1: "app.competitors.title", sources: ["src/app/app/competitors/page.tsx"], mustContain: ['"app.competitors"', 't("title")'] },
  "/app/reviews": { h1: "app.reviews.title", sources: ["src/app/app/reviews/page.tsx"], mustContain: ['"app.reviews"', 't("title")'] },
  "/app/health": { h1: "app.health.title", sources: ["src/app/app/health/page.tsx"], mustContain: ['"app.health"', 't("title")'] },
  "/app/alerts": { h1: "app.alerts.title", sources: ["src/app/app/alerts/page.tsx"], mustContain: ['"app.alerts"', 't("title")'] },
  "/app/keywords": { h1: "app.keywords.title", sources: ["src/app/app/keywords/page.tsx"], mustContain: [".app.keywords", "texts.title"] },
  "/app/rankings": { h1: "app.rankings.title", sources: ["src/app/app/rankings/page.tsx"], mustContain: ['"app.rankings"', 't("title")'] },
  "/app/site-audit": { h1: "app.siteAudit.title", sources: ["src/app/app/site-audit/page.tsx"], mustContain: ['"app.siteAudit"', 't("title")'] },
  "/app/citations": { h1: "app.citations.title", sources: ["src/app/app/citations/page.tsx"], mustContain: ['"app.citations"', 't("title")'] },
  "/app/domain": { h1: "app.domain.title", sources: ["src/app/app/domain/page.tsx"], mustContain: ['"app.domain"', 't("title")'] },
  "/app/search-console": { h1: "app.searchConsole.title", sources: ["src/app/app/search-console/page.tsx"], mustContain: ['"app.searchConsole"', 't("title")'] },
  "/app/reports": { h1: "app.clientReports.title", sources: ["src/app/app/reports/page.tsx"], mustContain: ['"app.clientReports"', 't("title")'] },
  "/app/keyword-lists": { h1: "app.keywordLists.title", sources: ["src/app/app/keyword-lists/page.tsx"], mustContain: ['"app.keywordLists"', 't("title")'] },
  "/app/prospect-proposals": { h1: "app.proposals.title", sources: ["src/app/app/prospect-proposals/page.tsx"], mustContain: ['"app.proposals"', 't("title")'] },
  "/app/clients": { h1: "app.clients.title", sources: ["src/app/app/clients/page.tsx", "src/features/clients/clients-screen.tsx"], mustContain: ['"app.clients"', 't("title")'] },
  "/app/posts": { h1: "app.calendario.title", sources: ["src/app/app/posts/page.tsx", "src/features/posts/calendar.tsx"], mustContain: ["PostCalendar", '"app.calendario"', 't("title")'] },
  "/app/posts/analyze": { h1: "app.alvo.postsTitle", sources: ["src/app/app/posts/analyze/page.tsx"], mustContain: ['"app.alvo"', 't("postsTitle")'] },
  "/app/ai-overview": { h1: "app.aiOverview.title", sources: ["src/app/app/ai-overview/page.tsx"], mustContain: ['"app.aiOverview"', 't("title")'] },
  "/app/connections": { h1: "app.telas.connections.title", sources: ["src/app/app/connections/page.tsx"], mustContain: ['"app.telas.connections"', 't("title")'] },
  "/app/team": { h1: "app.equipe.title", sources: ["src/app/app/team/page.tsx"], mustContain: ['"app.equipe"', 't("title")'] },
  "/app/brand": { h1: "app.marca.title", sources: ["src/app/app/brand/page.tsx"], mustContain: ['"app.marca"', 't("title")'] },
  "/app/account": { h1: "app.telas.account.title", sources: ["src/app/app/account/page.tsx"], mustContain: ['"app.telas.account"', 't("title")'] },
  "/app/report-bug": { h1: "app.reportBug.title", sources: ["src/app/app/report-bug/page.tsx"], mustContain: ['"app.reportBug"', 't("title")'] },
};

const OFF_MENU_SCREENS: Record<string, Screen> = {
  "/app/ai-overview/grid": { h1: "app.aiGrid.title", sources: ["src/app/app/ai-overview/grid/page.tsx"], mustContain: ['"app.aiGrid"', 't("title")'] },
  "/app/ai-overview/prompts": { h1: "app.aiPrompts.title", sources: ["src/app/app/ai-overview/prompts/page.tsx"], mustContain: ['"app.aiPrompts"', 't("title")'] },
  "/app/citations/build": { h1: "app.citationTracker.title", sources: ["src/app/app/citations/build/page.tsx"], mustContain: ['"app.citationTracker"', 't("title")'] },
  "/app/reviews/analyze": { h1: "app.alvo.reviewsTitle", sources: ["src/app/app/reviews/analyze/page.tsx"], mustContain: ['"app.alvo"', 't("reviewsTitle")'] },
  "/app/review-card": { h1: "app.alvo.cardTitle", sources: ["src/app/app/review-card/page.tsx"], mustContain: ['"app.alvo"', 't("cardTitle")'] },
};

function sidebarItems(): Array<{ href: string; key: string }> {
  const source = read("src/ui/app/sidebar.tsx");
  return [...source.matchAll(/\{ href: "([^"]+)", label: t\("([^"]+)"\)/g)].map((m) => ({ href: m[1], key: `app.nav.${m[2]}` }));
}

function routeFile(href: string): string {
  return `src/app${href}/page.tsx`;
}

function documentTitleKey(href: string): string | null {
  const match = /screenTitle\(t\("([^"]+)"\)\)/.exec(read(routeFile(href)));
  return match ? `app.titles.${match[1]}` : null;
}

describe("copy: one name per screen", () => {
  const items = sidebarItems();

  it("every sidebar item has a known page title", () => {
    assert.ok(items.length >= 25, "the sidebar items were not found in src/ui/app/sidebar.tsx: update sidebarItems() in this test");
    for (const { href, key } of items) {
      assert.ok(SCREENS[href], `${href} (${key}) is in the sidebar but not in SCREENS: add the route with the message key of its h1 to src/features/copy/names.test.ts`);
    }
  });

  it("each SCREENS entry still points at the h1 the page renders", () => {
    for (const [href, screen] of Object.entries({ ...SCREENS, ...OFF_MENU_SCREENS })) {
      const source = screen.sources.map(read).join("\n");
      for (const needle of screen.mustContain) {
        assert.ok(source.includes(needle), `${href}: ${needle} is no longer in ${screen.sources.join(", ")}. The page title moved: point SCREENS["${href}"] at the key the PageHeader title now uses`);
      }
    }
  });

  it("the sidebar label is the page h1 and the document title, in every language", () => {
    for (const locale of LOCALES) {
      for (const { href, key } of items) {
        const label = text(locale, key);
        const h1Key = SCREENS[href].h1;
        const h1 = text(locale, h1Key);
        assert.equal(h1, label, `${key} is "${label}" but the page title ${h1Key} is "${h1}" (${locale}): use the same words, see ${GLOSSARY}`);
        const titleKey = documentTitleKey(href);
        if (titleKey) {
          const title = text(locale, titleKey);
          assert.equal(title, label, `${key} is "${label}" but the browser tab title ${titleKey} is "${title}" (${locale}): use the same words, see ${GLOSSARY}`);
        }
      }
    }
  });

  it("a tool screen outside the menu has its h1 as the browser tab title, in every language", () => {
    const wrong = LOCALES.flatMap((locale) =>
      Object.entries(OFF_MENU_SCREENS).flatMap(([href, screen]) => {
        const titleKey = documentTitleKey(href);
        assert.ok(titleKey, `${href} sets no screenTitle(t("…")) document title`);
        const h1 = text(locale, screen.h1);
        const title = text(locale, titleKey);
        return title === h1 ? [] : [`${locale} ${titleKey} is "${title}" but the page title ${screen.h1} is "${h1}"`];
      }),
    );
    assert.deepEqual(wrong, [], "the browser tab title must use the words of the page title");
  });
});

const TOOL_TEXTS: Record<string, readonly string[]> = {
  "app.nav.profile": [
    "app.recommendations.screens.profile",
    "app.competitors.missingAction",
    "app.citationTracker.openProfile",
    "app.citations.openProfile",
    "app.siteAudit.openProfile",
    "app.searchConsole.openProfile",
    "app.rankings.noSiteAction",
    "app.clientReports.noClientsAction",
    "app.empresas.seeProfile",
  ],
  "app.nav.protection": ["app.credits.item.monitoringMonth", "app.credits.item.protectionMonth", "site.costs.protection", "site.costs.protectionAuto", "app.recommendations.screens.protection", "app.protection.back"],
  "app.nav.products": ["app.recommendations.screens.products"],
  "app.nav.services": ["app.recommendations.screens.services"],
  "app.nav.categories": ["app.credits.item.categoriesAnalysis", "app.credits.item.categoriesGridFallback", "site.costs.categories", "app.recommendations.screens.categories"],
  "app.nav.profileInsights": ["app.recommendations.screens.insights"],
  "app.nav.pre": ["app.credits.item.preAnalysisQuick", "app.credits.item.preAnalysisFull", "site.costs.quick", "site.costs.full", "app.home.read"],
  "app.nav.leads": ["app.credits.item.leadSearch", "site.costs.leads"],
  "app.nav.grid": [
    "app.credits.item.gridPoint",
    "app.credits.item.gridPointPremium",
    "app.credits.item.gridPointUltra",
    "site.costs.point",
    "site.costs.pointPremium",
    "site.costs.pointUltra",
    "app.recommendations.screens.grid",
    "app.home.seeGrid",
    "app.home.openGrid",
    "app.competitors.gridLink",
    "app.purchase.grid",
    "app.rankings.gridLink",
  ],
  "app.nav.campaigns": ["app.recommendations.screens.campaigns", "app.campaigns.back"],
  "app.nav.competitors": ["app.credits.item.competitors", "site.costs.competitors", "app.recommendations.screens.competitors", "app.reviewThemes.openCompetitors"],
  "app.competitors.gapTitle": ["app.credits.item.keywordGap", "site.costs.gap"],
  "app.nav.reviews": ["app.recommendations.screens.reviews", "app.aiOverview.tips.reviews.action"],
  "app.alvo.reviewsTitle": ["app.credits.item.reviewsAnalysis", "app.credits.item.reviewsAnalysisPer100", "site.costs.reviews"],
  "app.alvo.hotelTitle": ["app.credits.item.hotelReviewsAnalysis", "site.costs.hotel"],
  "app.alvo.cardTitle": ["app.credits.item.reviewCard", "app.credits.item.reviewCardOtherBusiness", "site.costs.card", "app.recommendations.screens.reviewCard"],
  "app.reviewThemes.title": ["app.credits.item.competitorReviewThemes", "site.costs.reviewThemes", "site.costs.competitorThemes"],
  "app.nav.health": ["app.credits.item.health", "site.costs.health", "app.recommendations.screens.health", "app.home.actOpenHealth", "app.profile.seeHealth"],
  "app.nav.alerts": ["app.webhooks.back"],
  "app.nav.keywords": ["app.credits.item.localKeywords", "app.credits.item.localKeywordsLive", "site.costs.keywords", "app.recommendations.screens.keywords", "app.aiOverview.tips.words.action"],
  "app.nav.rankings": ["app.credits.item.rankingKeyword", "site.costs.organic"],
  "app.nav.siteAudit": ["app.recommendations.screens.siteAudit", "app.searchConsole.pagesLink"],
  "app.nav.citations": ["app.recommendations.screens.citations"],
  "app.citationTracker.tabCheck": ["app.credits.item.citations", "site.costs.citations", "app.citationTracker.napLink"],
  "app.nav.domain": ["app.credits.item.domainOverview", "app.credits.item.domainBacklinks", "site.costs.domain"],
  "app.nav.calendar": ["app.recommendations.screens.posts", "app.aiOverview.tips.posts.action"],
  "app.nav.posts": ["app.credits.item.postsAnalysis", "site.costs.posts"],
  "app.nav.aiOverview": ["app.credits.item.aiOverviewCheck", "app.credits.item.aiAnswerClaude", "app.credits.item.aiAnswerPerplexity", "site.costs.aiOverview", "site.costs.aiClaude", "site.costs.aiPerplexity"],
  "app.aiGrid.title": ["app.aiOverview.schedule.gridLink"],
  "app.aiPrompts.title": ["site.costs.aiPrompts"],
  "app.nav.connections": ["app.alerts.goConnections", "app.calendario.schedule.connectLink", "app.empresas.backToConnections", "app.empresas.openConnections", "app.searchConsole.openConnections"],
};

const NOT_NAMED_AFTER_A_TOOL = new Set([
  "app.credits.item.connectProfile",
  "app.credits.item.categoriesCompletion",
  "app.credits.item.keywordVolume",
  "app.credits.item.reviewDraft",
  "app.credits.item.reviewDraftOwnAiKey",
  "app.credits.item.trendStandard",
  "app.credits.item.trendLive",
  "app.credits.item.businessSearch",
  "app.credits.item.postImage",
  "app.credits.item.monthlyPlan",
  "app.credits.item.payAsYouGo",
  "app.credits.item.creditPack",
  "app.credits.item.adjustment",
  "app.credits.item.stripe_refund",
  "app.credits.item.stripe_dispute",
  "app.credits.item.stripe_dispute_won",
  "app.credits.item.other",
  "site.costs.connect",
  "site.costs.businessSearch",
  "site.costs.draftOurs",
  "site.costs.postDraft",
  "site.costs.postImage",
  "site.costs.keywordVolume",
  "site.costs.keywordIdeas",
]);

const TOOL_NAMING_FAMILIES = ["app.credits.item.", "site.costs.", "app.recommendations.screens."];

function namesTool(value: string, name: string): boolean {
  const spellings = [name, name[0].toLowerCase() + name.slice(1)].map((spelling) => spelling.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<!\\p{L})(${spellings.join("|")})(?!\\p{L})`, "u").test(value);
}

const GRID_PRICE_TEXTS = [
  "app.grid.levelOption.standard",
  "app.grid.levelOption.premium",
  "app.grid.levelOption.ultra",
  "site.costs.point",
  "site.costs.pointPremium",
  "site.costs.pointUltra",
  "site.items.grid.cost",
  "site.items.grid.price",
  "demo.page.costs.gridCredits",
  "ceu.rankLede",
  "screens.grid.body",
];

const GRID_CELL_WORDS = /\b(points?|pins?|pontos?|puntos?)\b/g;

describe("copy: one name per tool", () => {
  it("credit history items, price rows and buttons say the tool's name from the menu or its screen title, in every language", () => {
    const wrong = LOCALES.flatMap((locale) =>
      Object.entries(TOOL_TEXTS).flatMap(([nameKey, keys]) => {
        const name = text(locale, nameKey);
        return keys.filter((key) => !namesTool(text(locale, key), name)).map((key) => `${locale} ${key} is "${text(locale, key)}" but the tool is "${name}" (${nameKey})`);
      }),
    );
    assert.deepEqual(wrong, [], "use the tool's name from the menu, or from its screen title when it has no menu item");
  });

  it("every credit history item, price row and recommendation button is listed under its tool", () => {
    const listed = new Set(Object.values(TOOL_TEXTS).flat());
    const unlisted = [...TEXTS.en.keys()].filter((key) => TOOL_NAMING_FAMILIES.some((family) => key.startsWith(family)) && !listed.has(key) && !NOT_NAMED_AFTER_A_TOOL.has(key));
    assert.deepEqual(unlisted, [], "add each key to TOOL_TEXTS under the tool it names, or to NOT_NAMED_AFTER_A_TOOL in src/features/copy/names.test.ts");
  });

  it("rank grid prices count the grid in the word the grid screen uses for one of its cells", () => {
    const wrong = LOCALES.flatMap((locale) => {
      const cell = text(locale, "app.grid.runPin").split(" ").at(-1) ?? "";
      return GRID_PRICE_TEXTS.filter((key) => {
        const words = withoutPlaceholders(text(locale, key)).match(GRID_CELL_WORDS) ?? [];
        return words.length === 0 || words.some((word) => !word.startsWith(cell));
      }).map((key) => `${locale} ${key} is "${text(locale, key)}" but the grid screen calls a cell "${cell}"`);
    });
    assert.deepEqual(wrong, [], "price the rank grid per cell with the grid screen's word");
  });
});

const SHORT_KEY = /(^|[a-z0-9])(title|label|button|cta|tab|nav)$/i;

function isShortKey(key: string): boolean {
  const leaf = key.split(".").at(-1) ?? key;
  const match = SHORT_KEY.exec(leaf);
  if (!match) return false;
  const suffix = match[2];
  return match.index === 0 || suffix[0] === suffix[0].toUpperCase() || leaf === suffix.toLowerCase();
}

function sentences(value: string): number {
  return (withoutPlaceholders(value).trim().match(/[.?](\s|$)/g) ?? []).length;
}

describe("copy: rules from the unslop pass", () => {
  it("titles, labels, buttons, tabs and menu items end without a period", () => {
    for (const locale of LOCALES) {
      for (const [key, value] of TEXTS[locale]) {
        const trimmed = withoutPlaceholders(value).trim();
        if (!/[^.]\.$/.test(trimmed)) continue;
        const menu = /^(app\.)?nav\./.test(key) && sentences(value) === 1;
        assert.ok(!isShortKey(key) && !menu, `${locale} ${key} ends with a period: "${value}". Titles, labels, buttons, tabs and menu items end without one: drop the period, or give the key a name that says it holds a sentence`);
      }
    }
  });

  it("no exclamation marks", () => {
    for (const locale of LOCALES) {
      for (const [key, value] of TEXTS[locale]) {
        assert.ok(!/[!¡]/.test(value), `${locale} ${key} has an exclamation mark: "${value}". Say it as a plain statement`);
      }
    }
  });

  it("no hype words and no em dashes", () => {
    const banned = /\b(seamless(ly)?|effortless(ly)?|unlock(s|ed|ing)?|empower(s|ed|ing)?|elevate(s|d)?|game[- ]chang(er|ing)|supercharge[sd]?|revolutioni[sz]e[sd]?|magic(al)?|cutting[- ]edge|leverage[sd]?|delve[sd]?|whether you're)\b/i;
    for (const [key, value] of TEXTS.en) {
      const hit = banned.exec(value);
      assert.ok(!hit, `en ${key} uses "${hit?.[0]}": "${value}". Say what the screen does instead`);
    }
    for (const locale of LOCALES) {
      for (const [key, value] of TEXTS[locale]) {
        assert.ok(!value.includes("—"), `${locale} ${key} has an em dash: "${value}". Use a comma, a colon or two sentences`);
      }
    }
  });
});

const SAME_IN_EVERY_LANGUAGE = new Set([
  "Ana R.", "Apontador", "Argentina", "Backlinks", "Blog", "CID", "Café Central", "Café do Largo", "Caio M.", "ChIJ-example-largo", "ChatGPT", "Chile",
  "Chrome Web Store", "Claude", "Claude Code", "Client secret", "Colombia", "Demo", "Discord", "Docs", "English", "Español", "Facebook", "Feature ID",
  "Forno da Vila", "Foursquare", "Gemini", "Google", "Google Maps", "Info", "Júlia P.", "Legal", "Logo", "Maps", "No", "Ok", "Open Map SEO",
  "PDF", "Padaria do Largo", "Paraguay", "Perplexity", "Pin", "Place ID", "Popup", "Portugal", "Português", "Postgres.", "Posts", "Premium, top 20",
  "Pix", "Pão da Praça", "Search Console", "Selector", "Slack", "Ultra, top 100", "Uruguay", "Vale Verde", "Webhook", "Wi-Fi", "{km} km", "{n} km", "{n} pts",
  "−6 pts", "−8 pts", "ARP", "ATRP", "SoLV", "ARP {arp} · ATRP {atrp} · SoLV {solv}%",
  "“{keyword}”: ARP {arp} · ATRP {atrp} · SoLV {solv}%.",
  "CPC", "–", "Local", "General", "{n} / {total}", "{rating} ★",
]);

describe("copy: translations", () => {
  it("pt-BR and es have the same keys as en", () => {
    const base = [...TEXTS.en.keys()].sort();
    for (const locale of ["pt-BR", "es"] as const) {
      assert.deepEqual([...TEXTS[locale].keys()].sort(), base, `messages/${locale}.json and extension/_locales/${EXTENSION_FOLDER[locale]} must have exactly the keys of the English files`);
    }
  });

  it("pt-BR and es are not left in English", () => {
    for (const locale of ["pt-BR", "es"] as const) {
      for (const [key, value] of TEXTS[locale]) {
        if (value !== TEXTS.en.get(key)) continue;
        if (!/[A-Za-zÀ-ÿ]{2,}/.test(withoutPlaceholders(value))) continue;
        assert.ok(SAME_IN_EVERY_LANGUAGE.has(value), `${locale} ${key} is still the English "${value}": translate it, or add it to SAME_IN_EVERY_LANGUAGE in src/features/copy/names.test.ts when it is a product name, a proper name or a number`);
      }
    }
  });
});

const OLD_NAMES: Record<Locale, Array<[RegExp, string]>> = {
  en: [
    [/\bcredit balance\b/i, "balance"],
    [/\bremaining credits\b/i, "balance"],
    [/\branking grid\b/i, "rank grid"],
    [/\bGoogle Business\b(?! Profile)/, "Google Business Profile"],
    [/^Profile score$/, "Health score"],
    [/\bcredit packs?\b/i, "Monthly plan or Pay as you go"],
    [/\bpay[- ]per[- ]use\b/i, "Pay as you go"],
    [/\bsubscription plans?\b/i, "Monthly plan"],
    [/\bSearch Console insights\b/i, "Search Console"],
  ],
  "pt-BR": [
    [/\bsaldo de créditos\b/i, "saldo"],
    [/\bgrade de ranking\b/i, "grade de posição"],
    [/\bGoogle (Empresa|Business)\b(?! Profile)/, "Perfil da Empresa no Google"],
    [/\bpostage(m|ns)\b/i, "post, posts"],
    [/\bInsights do\b/, "Desempenho do perfil"],
    [/^Nota do perfil$/, "Nota de saúde"],
    [/\bpacotes? de créditos\b/i, "Plano mensal ou Pague pelo uso"],
    [/\b(pague|paga|pagar) conforme (usa|uso)\b/i, "Pague pelo uso"],
    [/\bplanos? de assinatura\b/i, "Plano mensal"],
  ],
  es: [
    [/\bsaldo de créditos\b/i, "saldo"],
    [/\bgrilla\b/i, "cuadrícula de posición"],
    [/\bGoogle (Empresa|Business)\b/, "Perfil de Empresa de Google"],
    [/\bInsights del?\b/, "Rendimiento del perfil"],
    [/\bempresas? en uso\b/i, "negocio en uso"],
    [/^Nota de la (ficha|perfil)$/, "Nota de salud"],
    [/\bpaquetes? de créditos\b/i, "Plan mensual o Pago por uso"],
    [/\b(paga|pagas|pagar) según (uses?|uso)\b/i, "Pago por uso"],
    [/\bplan(es)? de suscripción\b/i, "Plan mensual"],
  ],
};

describe("copy: the glossary names", () => {
  it("old names for the same thing do not come back", () => {
    for (const locale of LOCALES) {
      for (const [key, value] of TEXTS[locale]) {
        for (const [pattern, canonical] of OLD_NAMES[locale]) {
          const hit = pattern.exec(value);
          assert.ok(!hit, `${locale} ${key} says "${hit?.[0]}": the glossary name is "${canonical}", see ${GLOSSARY}`);
        }
      }
    }
  });
});

const CANONICAL: Record<Locale, { plan: string; payg: string }> = {
  en: { plan: "Monthly plan", payg: "Pay as you go" },
  "pt-BR": { plan: "Plano mensal", payg: "Pague pelo uso" },
  es: { plan: "Plan mensual", payg: "Pago por uso" },
};

describe("copy: what the account pays for", () => {
  it("the activation screen, the pricing cards and the Terms use the glossary names", () => {
    for (const locale of LOCALES) {
      const { plan, payg } = CANONICAL[locale];
      assert.equal(text(locale, "offer.monthlyTitle"), plan, `${locale} offer.monthlyTitle: the glossary name is "${plan}", see ${GLOSSARY}`);
      assert.equal(text(locale, "site.plans.kickerPlan"), plan, `${locale} site.plans.kickerPlan: the glossary name is "${plan}", see ${GLOSSARY}`);
      assert.equal(text(locale, "offer.paygTitle"), payg, `${locale} offer.paygTitle: the glossary name is "${payg}", see ${GLOSSARY}`);
      assert.equal(text(locale, "site.plans.kickerPayg"), payg, `${locale} site.plans.kickerPayg: the glossary name is "${payg}", see ${GLOSSARY}`);
    }
  });
});
