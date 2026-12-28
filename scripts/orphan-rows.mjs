import { existsSync } from "node:fs";
import { createRequire } from "node:module";

import { sqliteDatabaseFile } from "./backup.mjs";

const requireModule = createRequire(import.meta.url);

const ACCOUNTS = "contas";
export const ACCOUNT_TABLES = [
  "agency_client_locations",
  "agency_clients",
  "agendas_relatorio",
  "ai_visibility_schedules",
  "alertas_perfil",
  "auditorias_site",
  "grid_campaign_runs",
  "insights_days",
  "insights_months",
  "listas_ofertas",
  "ofertas_da_empresa",
  "preferencias_alerta",
  "relatorios_cliente",
  "search_term_months",
  "vigias_perfil",
];

const deleteOrphans = (table) => `DELETE FROM "${table}" WHERE NOT EXISTS (SELECT 1 FROM "${ACCOUNTS}" WHERE "${ACCOUNTS}".id = "${table}".account_id)`;

export async function deleteOrphanRows({ url }) {
  if (url.startsWith("file:")) return deleteInSqlite(url);
  if (/^postgres(ql)?:\/\//i.test(url)) return deleteInPostgres(url);
  return 0;
}

function deleteInSqlite(url) {
  const file = sqliteDatabaseFile(url);
  if (!existsSync(file)) return 0;
  const Database = requireModule("better-sqlite3");
  const database = new Database(file);
  try {
    const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    if (!tables.has(ACCOUNTS)) return 0;
    const present = ACCOUNT_TABLES.filter((table) => tables.has(table));
    return database.transaction(() => present.reduce((deleted, table) => deleted + database.prepare(deleteOrphans(table)).run().changes, 0))();
  } finally {
    database.close();
  }
}

async function deleteInPostgres(url) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema()");
    const tables = new Set(rows.map((row) => row.name));
    if (!tables.has(ACCOUNTS)) return 0;
    let deleted = 0;
    for (const table of ACCOUNT_TABLES) if (tables.has(table)) deleted += (await client.query(deleteOrphans(table))).rowCount;
    return deleted;
  } finally {
    await client.end();
  }
}
