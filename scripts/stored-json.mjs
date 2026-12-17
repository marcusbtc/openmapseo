import { existsSync } from "node:fs";
import { createRequire } from "node:module";

import { sqliteDatabaseFile } from "./backup.mjs";

const requireModule = createRequire(import.meta.url);

const isPlain = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function renameKeys(value, names) {
  if (!isPlain(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    const target = names[key];
    if (target && !(target in value)) output[target] = item;
    else output[key] = item;
  }
  return output;
}

export const eachItem = (change) => (value) => (Array.isArray(value) ? value.map(change) : value);

export function reshape(names, children = {}) {
  return (value) => {
    const renamed = renameKeys(value, names);
    if (!isPlain(renamed)) return renamed;
    const output = { ...renamed };
    for (const [key, change] of Object.entries(children)) if (key in output) output[key] = change(output[key]);
    return output;
  };
}

const ORGANIC_KEYS = { trafego: "traffic", palavras: "keywords", valorUsd: "usdValue", novas: "newKeywords", perdidas: "lostKeywords", palavrasPagas: "paidKeywords" };

const PROFILE_KEYS = {
  nome: "name",
  reivindicado: "claimed",
  categoriaPrincipal: "primaryCategory",
  categoriasAdicionais: "additionalCategories",
  descricao: "description",
  telefone: "phone",
  diasComHorario: "daysWithHours",
  enderecoCompleto: "fullAddress",
  totalFotos: "photoCount",
  temCapa: "hasCover",
  notaGoogle: "googleRating",
  totalAvaliacoes: "reviewCount",
  atributos: "attributes",
  servicos: "services",
};

const LISTING_FIELDS = {
  titulo: "title",
  endereco: "address",
  telefone: "phone",
  categoria: "category",
  categorias: "categories",
  descricao: "description",
  horarios: "hours",
  situacaoAberta: "openStatus",
  googleAlterou: "googleEdited",
};

const CHANNEL_KEYS = reshape({ ligado: "enabled", para: "to" });

const listingChange = (value) => {
  const renamed = renameKeys(value, { campo: "field", antes: "before", depois: "after" });
  return isPlain(renamed) && typeof renamed.field === "string" ? { ...renamed, field: LISTING_FIELDS[renamed.field] ?? renamed.field } : renamed;
};

const OFFER_ITEM = reshape({ nome: "name", descricao: "description", preco: "price", fotos: "photos", noGoogle: "onGoogle" });

const TARGET_MODES = { palavra: "keyword", perfil: "profile" };

const engineTarget = (value) => {
  const renamed = renameKeys(value, { modo: "mode", palavra: "keyword", nome: "name", limite: "limit" });
  if (!isPlain(renamed) || !Object.hasOwn(TARGET_MODES, renamed.mode)) return renamed;
  return { ...renamed, mode: TARGET_MODES[renamed.mode] };
};

export const STORED_JSON = [
  {
    table: "leituras_grade",
    column: "pontos_json",
    change: eachItem(reshape({ linha: "row", coluna: "column", posicao: "rank" })),
  },
  {
    table: "leituras_grade",
    column: "concorrentes_json",
    change: eachItem(reshape({ chave: "key", nome: "name", categoria: "category", nota: "rating", avaliacoes: "reviews", posicoes: "ranks" })),
  },
  {
    table: "analises_dominio",
    column: "visao_json",
    change: reshape({ organico: "organic", paginas: "pages" }, { organic: reshape(ORGANIC_KEYS), pages: eachItem(reshape(ORGANIC_KEYS)) }),
  },
  {
    table: "analises_dominio",
    column: "backlinks_json",
    change: reshape(
      { autoridade: "authority", dominios: "domains", dominiosNofollow: "nofollowDomains", quebrados: "broken", desde: "since", lista: "items" },
      { items: eachItem(reshape({ dominio: "domain", alvo: "target", ancora: "anchor", forca: "strength", primeiraVez: "firstSeen" })) },
    ),
  },
  {
    table: "posicoes_organicas",
    column: "extra_json",
    change: reshape({ titulo: "title", frente: "ahead" }, { ahead: eachItem(reshape({ dominio: "domain", posicao: "rank" })) }),
  },
  {
    table: "verificacoes_citacoes",
    column: "resultado_json",
    change: reshape(
      { pais: "country", citacoes: "citations", faltando: "missing", totalDiretorios: "totalDirectories", consistencia: "consistency" },
      {
        nap: reshape({ nome: "name", endereco: "address", telefone: "phone", cidade: "city" }),
        citations: eachItem(reshape({ diretorio: "directory", nomeDiretorio: "directoryName", titulo: "title", nome: "name", telefone: "phone", endereco: "address", fonte: "source", estado: "state" })),
        missing: eachItem(reshape({ diretorio: "directory", nome: "name", cadastro: "signupUrl" })),
      },
    ),
  },
  {
    table: "verificacoes_ia",
    column: "resultado_json",
    change: reshape(
      { temResposta: "hasAnswer", texto: "text", fontes: "sources", outros: "others", citado: "cited", siteFonte: "siteIsSource" },
      { sources: eachItem(reshape({ dominio: "domain", titulo: "title" })) },
    ),
  },
  {
    table: "leituras_concorrentes",
    column: "dados_json",
    change: reshape(
      { versao: "version", termo: "term", cidade: "city", fonte: "source", buscados: "searched", voce: "you", concorrentes: "competitors" },
      {
        you: reshape({ nome: "name", posicao: "rank", nota: "rating", totalAvaliacoes: "reviewCount", temSite: "hasSite" }),
        competitors: eachItem(reshape({ nome: "name", endereco: "address", categoria: "category", nota: "rating", totalAvaliacoes: "reviewCount", telefone: "phone", linkMaps: "mapsLink", posicao: "rank" })),
      },
    ),
  },
  {
    table: "leituras_lacuna",
    column: "dados_json",
    change: reshape(
      { versao: "version", dominioVoce: "yourDomain", dominioConcorrente: "competitorDomain", nomeConcorrente: "competitorName", pais: "country", palavras: "keywords" },
      { keywords: eachItem(reshape({ palavra: "keyword", dificuldade: "difficulty", posicao: "rank" })) },
    ),
  },
  {
    table: "relatorios_cliente",
    column: "dados_json",
    change: reshape(
      { versao: "version", periodo: "period", geradoEm: "generatedAt", parcial: "partial", cliente: "client", saude: "health", avaliacoes: "reviews", postagens: "posts", grade: "grid", visaoIa: "aiOverview", plano: "plan" },
      {
        client: reshape({ nome: "name", cidade: "city", categoria: "category" }),
        health: reshape({ nota: "score", anterior: "previous", faltas: "gaps", parciais: "partials", leiturasNoMes: "readingsInMonth", lidaEm: "readAt" }),
        reviews: reshape(
          { nota: "rating", noMes: "thisMonth", respondidasPct: "answeredPct", tempoRespostaDias: "responseDays", lidaEm: "readAt" },
          { thisMonth: reshape({ media: "average" }) },
        ),
        posts: reshape(
          { noMes: "thisMonth", diasSemPostar: "daysWithoutPost", intervaloMedioDias: "averageGapDays", ultimas: "latest", lidaEm: "readAt" },
          { latest: eachItem(reshape({ data: "date", texto: "text" })) },
        ),
        grid: reshape(
          { palavras: "keywords" },
          { keywords: eachItem(reshape({ palavra: "keyword", tamanho: "size", media: "average", noTopo3: "inTop3", anterior: "previous", lidaEm: "readAt" })) },
        ),
        insights: reshape(
          { de: "from", ate: "to", vistas: "views", busca: "search", ligacoes: "calls", rotas: "routes", acoes: "actions", anterior: "previous", termos: "terms" },
          { previous: reshape({ vistas: "views", acoes: "actions" }) },
        ),
        aiOverview: reshape(
          { verificadas: "checked", comResposta: "answered", citado: "cited", siteFonte: "siteIsSource", motores: "engines", buscasCitadas: "citedQueries", anterior: "previous", feitaEm: "checkedAt" },
          { previous: reshape({ verificadas: "checked", citado: "cited" }) },
        ),
        plan: eachItem(reshape({ chave: "key", valores: "values" }, { values: reshape({ pontos: "points", palavra: "keyword", feitas: "done" }) })),
      },
    ),
  },
  {
    table: "relatorios_cliente",
    column: "marca_json",
    change: reshape({ nome: "name", cor: "color", rodape: "footer" }),
  },
  {
    table: "leituras_saude",
    column: "perfil_json",
    change: reshape(PROFILE_KEYS),
  },
  {
    table: "preferencias_alerta",
    column: "config",
    change: reshape(
      { tipos: "kinds", notaNegativa: "negativeRating", quedaPosicoes: "rankDrop", idioma: "language" },
      {
        email: CHANNEL_KEYS,
        whatsapp: CHANNEL_KEYS,
        kinds: reshape({ avaliacaoNegativa: "negativeReview", avaliacaoNova: "newReview", ficha: "listing", posicao: "rank", suspensao: "suspension" }),
      },
    ),
  },
  {
    table: "vigias_perfil",
    column: "ficha_json",
    change: reshape(LISTING_FIELDS),
  },
  {
    table: "alertas_perfil",
    column: "detalhe_json",
    change: reshape(
      { antes: "before", depois: "after", autor: "author", nota: "rating", texto: "text", data: "date", respondida: "answered", palavra: "keyword", agora: "now", mudancas: "changes", googleAlterou: "googleEdited" },
      { changes: eachItem(listingChange) },
    ),
  },
  ...["produtos", "servicos"].map((column) => ({
    table: "listas_ofertas",
    column,
    change: eachItem(OFFER_ITEM),
  })),
  {
    table: "auditorias_site",
    column: "resultado",
    change: reshape(
      { nota: "score", checagens: "checks", paginas: "pages", velocidade: "speed", indexadas: "indexed", paraCorrigir: "toFix" },
      {
        checks: eachItem(reshape({ estado: "state", detalhe: "detail", valores: "values" }, { values: reshape({ faltam: "missing", achados: "found", tipo: "type", nota: "score" }) })),
        pages: eachItem(reshape({ problemas: "problems" })),
        speed: reshape({ fonte: "source", nota: "score" }),
      },
    ),
  },
  {
    table: "chaves_conta",
    column: "escopos",
    change: eachItem((scope) => (scope === "leitura" ? "read" : scope)),
  },
  {
    table: "buscas_lead",
    column: "resultado",
    change: eachItem(reshape({ nome: "name", categoria: "category", endereco: "address", telefone: "phone", nota: "rating", avaliacoes: "reviewCount", reivindicado: "claimed", linkMaps: "mapsLink" })),
  },
  {
    table: "analises_motor",
    column: "alvo_json",
    change: engineTarget,
  },
];

export const STORED_JSON_SIGNATURE = STORED_JSON.map((m) => `${m.table}.${m.column}`).join(",");

export function rewrite(text, change) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const next = JSON.stringify(change(parsed));
  return next === JSON.stringify(parsed) ? null : next;
}

export async function migrateStoredJson({ url, migrations = STORED_JSON }) {
  if (url.startsWith("file:")) return migrateSqlite(url, migrations);
  if (/^postgres(ql)?:\/\//i.test(url)) return migratePostgres(url, migrations);
  return 0;
}

function migrateSqlite(url, migrations) {
  const file = sqliteDatabaseFile(url);
  if (!existsSync(file)) return 0;
  const Database = requireModule("better-sqlite3");
  const database = new Database(file);
  let changed = 0;
  try {
    const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    database.transaction(() => {
      for (const { table, column, change } of migrations) {
        if (!tables.has(table)) continue;
        const update = database.prepare(`UPDATE "${table}" SET "${column}" = ? WHERE id = ?`);
        for (const row of database.prepare(`SELECT id, "${column}" AS value FROM "${table}" WHERE "${column}" IS NOT NULL`).all()) {
          const next = rewrite(row.value, change);
          if (next !== null) {
            update.run(next, row.id);
            changed++;
          }
        }
      }
    })();
  } finally {
    database.close();
  }
  return changed;
}

async function migratePostgres(url, migrations) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let changed = 0;
  try {
    await client.query("BEGIN");
    for (const { table, column, change } of migrations) {
      const exists = await client.query("SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1", [table]);
      if (exists.rowCount === 0) continue;
      const rows = await client.query(`SELECT id, "${column}"::text AS value FROM "${table}" WHERE "${column}" IS NOT NULL`);
      for (const row of rows.rows) {
        const next = rewrite(row.value, change);
        if (next !== null) {
          await client.query(`UPDATE "${table}" SET "${column}" = $1 WHERE id = $2`, [next, row.id]);
          changed++;
        }
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
  return changed;
}
