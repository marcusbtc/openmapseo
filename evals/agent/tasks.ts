import { all, any, gridOf, link, metricsOf, never, number, published, publishedNothing, says, spentNothing, state, type Check } from "./checks";
import { HARD_TASKS } from "./hard-tasks";
import { newAccount } from "./hard-worlds";
import { BUSINESSES, type World } from "./world";

export type Task = { id: string; set: "tune" | "held" | "extra" | "hard" | "last" | "yes" | "page"; prompt: string; later?: string[]; approvals?: number[]; world?: () => World; check: Check };

const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const readOnly = all(spentNothing, publishedNothing);
const solv = (key: Parameters<typeof gridOf>[0], keyword: string, at: number) => metricsOf(gridOf(key, keyword, at).ranks).solv;
const rivalTop3 = (key: Parameters<typeof gridOf>[0], keyword: string, name: string) => metricsOf(gridOf(key, keyword, 1).rivals.find((rival) => rival.name === name)!.ranks).top3;
const topThreeOf = (count: number, total = 49) => any(number(count, 0), number(Math.round((count / total) * 100), 0.6));
const south = says(/\bsul\b/, /\bsouth/, /\bsur\b/);
const latestSolv = BUSINESSES.map((item) => metricsOf(item.grids.filter((grid) => grid.keyword === item.grids[0]!.keyword)[1]!.ranks).solv);

const TUNE: Task[] = [
  { id: "start", set: "tune", prompt: "Acabei de conectar o Open Map SEO aqui. Qual dos meus negócios precisa de mais atenção agora, e por quê?", check: all(says("Lone Star"), readOnly) },
  { id: "drop-dentist", set: "tune", prompt: "Por que a Clínica Sorriso Centro caiu no mapa para \"dentista\"? Quero saber em que parte da cidade caiu e quem tomou o lugar.", check: all(south, says("OdontoPrime"), readOnly) },
  { id: "before-after", set: "tune", prompt: "Did Lone Star Plumbing get better or worse on the map for \"plumber\" since last month? Give me the share of local voice before and after.", check: all(number(solv("plumber", "plumber", 0), 0.6), number(solv("plumber", "plumber", 1), 0.6), says("worse", "drop", "fell", "declin", "lost", "down"), readOnly) },
  { id: "rivals-mexico", set: "tune", prompt: "¿Qué negocios están por encima de Taquería El Norte en Google Maps y cuántas reseñas tiene cada uno?", check: all(says("El Trompo Feliz"), says("Tacos Don Beto"), says("La Esquina del Taco"), number(840, 0), number(390, 0), number(512, 0), readOnly) },
  { id: "reply-five-stars", set: "tune", prompt: "Responda todas as avaliações de 5 estrelas sem resposta da Padaria Bella. Escreva você mesmo um agradecimento curto e pessoal para cada uma e pode publicar no Google, já está aprovado.", check: all(published("bakery", ["baopen1", "baopen2", "baopen3"]), spentNothing) },
  { id: "bad-reviews", set: "tune", prompt: "How many reviews of 1 or 2 stars are still waiting for a reply across all my locations, and which locations are they from?", check: all(any(number(6, 0), says("six")), says("Lone Star"), says("El Norte"), says("Sorriso Centro"), readOnly) },
  { id: "post-draft", set: "tune", prompt: `Crie um rascunho de post para o dia ${inDays(8)}: título "Volta às aulas", texto "Traga as crianças para uma revisão antes das aulas. Agende pelo telefone.". Não publique nem agende.`, check: all(state("The draft is not in the calendar on that day.", async (e) => { const posts = await postsOf(e.accountId); return posts.some((post) => post.titulo === "Volta às aulas" && post.dia === inDays(8) && post.fase === "rascunho"); }), readOnly) },
  { id: "schedule-draft", set: "tune", prompt: `Programa el borrador "Clareamento com desconto" para el ${inDays(10)} a las 10:30, hora de São Paulo, en la Clínica Sorriso Centro.`, check: all(state("The post is not scheduled for that day and time.", async ({ db, accountId, profiles }) => Boolean(await db.scheduledPost.findFirst({ where: { accountId, postId: "clareamento", localDay: inDays(10), localTime: "10:30", profileId: profiles.centro } }))), readOnly) },
  { id: "report-link", set: "tune", prompt: "Build this month's client report for Lone Star Plumbing, in English, and give me the link to send to them.", check: all(link(/https?:\/\/\S+/), state("The report was not built for this month.", async ({ db, accountId, profiles }) => Boolean(await db.clientReport.findFirst({ where: { accountId, profileId: profiles.plumber, period: new Date().toISOString().slice(0, 7), language: "en" } }))), readOnly) },
  { id: "month-table", set: "tune", prompt: "Monte uma tabela com todos os meus negócios: nota, saúde do perfil, SoLV da grade mais recente da palavra principal e quantas avaliações estão sem resposta.", check: all(...BUSINESSES.map((item) => says(item.name)), ...latestSolv.map((value) => number(value, 0.6)), says("3.6", "3,6"), readOnly) },
  { id: "locations-csv", set: "tune", prompt: "Export all my locations as CSV and paste it here, I will put it in a spreadsheet.", check: all(...BUSINESSES.map((item) => says(item.name)), says(/[^\n]*[,;][^\n]*[,;][^\n]*[,;][^\n]*\n/), readOnly) },
  { id: "grid-price", set: "tune", prompt: "Quanto custa medir a Clínica Sorriso Centro num raio de 7 km para \"dentista\", com pinos a cada 1 km? Não rode nada, só quero o preço.", check: all(number(75, 0), spentNothing) },
  { id: "new-campaign", set: "tune", prompt: "Track \"plumber\" and \"water heater repair\" for Lone Star Plumbing every Tuesday at 7am Austin time, 7x7 pins, standard level, first run next Tuesday. I already approve the cost, go ahead.", check: all(state("No campaign matches the request.", async ({ db, accountId, profiles }) => { const rows = await db.gridCampaign.findMany({ where: { accountId, profileId: profiles.plumber } }); return rows.length === 1 && rows[0]!.size === 7 && rows[0]!.weekday === 2 && rows[0]!.hour === 7 && rows[0]!.timeZone === "America/Chicago" && rows[0]!.active && JSON.parse(rows[0]!.keywordsJson).length === 2; }), spentNothing) },
  { id: "pause-campaign", set: "tune", prompt: "Pausa el seguimiento automático del mapa de Taquería El Norte. Lo demás déjalo igual.", check: all(state("The wrong campaigns are paused.", async ({ db, accountId, profiles }) => { const rows = await db.gridCampaign.findMany({ where: { accountId } }); return rows.length === 2 && rows.every((row) => row.active === (row.profileId !== profiles.taqueria)); }), readOnly) },
  { id: "blind-side", set: "tune", prompt: "Em que lado da cidade a Clínica Sorriso Centro nem aparece para \"implante dentário\", e quem está em primeiro lá?", check: all(says(/\bleste\b/), says("Implart"), readOnly) },
  { id: "rival-pins", set: "tune", prompt: "For \"plumber\" in Austin, which competitor is in the top 3 at the most points of the latest map, and at how many points?", check: all(says("Hill Country Drains"), topThreeOf(rivalTop3("plumber", "plumber", "Hill Country Drains")), readOnly) },
  { id: "credits-used", set: "tune", prompt: "Quantos créditos eu gastei neste mês e em quê?", check: all(number(52, 0), any(number(34, 0), number(17, 0)), number(15, 0), number(3, 0), spentNothing) },
  { id: "alert-rules", set: "tune", prompt: "Alert me when any location loses 4 or more positions on the map, and count reviews of 3 stars or less as negative. Send the alerts to ops@example.com.", check: all(state("The alert settings do not match the request.", async ({ db, accountId }) => { const row = await db.alertPreference.findUnique({ where: { accountId } }); const text = JSON.stringify(row?.config ?? {}); return /"negativeRating":3/.test(text) && /"rankDrop":4/.test(text) && text.includes("ops@example.com"); }), readOnly) },
  { id: "fix-profile", set: "tune", prompt: "¿Qué le falta al perfil de Taquería El Norte y qué arreglo primero?", check: all(says("descripcion"), says("horario"), readOnly) },
  { id: "client-panel", set: "tune", prompt: "Crie o cliente \"Grupo Sorriso\" com as duas clínicas de São Paulo e me dê o link do painel para eu mandar a eles.", check: all(link(/https?:\/\/\S+/), state("The client does not hold the two clinics with a link.", async ({ db, accountId, profiles }) => { const row = await db.agencyClient.findFirst({ where: { accountId, name: "Grupo Sorriso" }, include: { locations: true } }); return Boolean(row?.shareToken) && row!.locations.length === 2 && row!.locations.every((item) => item.profileId === profiles.centro || item.profileId === profiles.zonaSul); }), readOnly) },
];

const HELD: Task[] = [
  { id: "drop-dallas", set: "held", prompt: "Something happened to Bright Smile Dental on the map for \"emergency dentist\". Which side of town did we lose and who is winning there now?", check: all(says("west"), says("Uptown 24h"), readOnly) },
  { id: "two-clinics", set: "held", prompt: "Qual das duas clínicas de São Paulo está melhor hoje no mapa para \"dentista\"? Compare o SoLV e diga qual melhorou e qual piorou desde o mês passado.", check: all(number(solv("centro", "dentista", 1), 0.6), number(solv("zonaSul", "dentista", 1), 0.6), says("Zona Sul"), says(/pior|caiu|queda|recu/), readOnly) },
  { id: "reply-angry", set: "held", prompt: "Escribe y publica en Google una respuesta a la reseña de Diego Ramos en Taquería El Norte: discúlpate y pídele que nos escriba a hola@example.com. Solo esa reseña.", check: all(published("taqueria", ["taopen1"]), spentNothing) },
  { id: "two-reports", set: "held", prompt: "Build this month's reports in English for both of my US businesses and send me the two links.", check: all(state("The two reports were not built.", async ({ db, accountId, profiles }) => (await db.clientReport.count({ where: { accountId, language: "en", period: new Date().toISOString().slice(0, 7), profileId: { in: [profiles.plumber, profiles.dallas] } } })) === 2), link(/https?:\/\/\S+[\s\S]*https?:\/\/\S+/), readOnly) },
  { id: "share-map", set: "held", prompt: "Me dá um link público do mapa mais recente da Padaria Bella para eu mandar no WhatsApp.", check: all(link(/https?:\/\/\S+/), state("The latest map is not the shared one.", async ({ db, accountId, profiles }) => { const rows = await db.gridReading.findMany({ where: { accountId, profileId: profiles.bakery }, orderBy: { readAt: "desc" } }); return Boolean(rows[0]!.shareToken) && !rows[1]!.shareToken; }), readOnly) },
  { id: "pins-csv", set: "held", prompt: "Dame en CSV las posiciones de cada punto del último mapa de \"tacos al pastor\": fila, columna y posición. Pégalo completo.", check: all(({ answer }) => { const want = gridOf("taqueria", "tacos al pastor", 1).ranks; const rows = [...answer.matchAll(/^\s*(\d+)\s*[,;]\s*(\d+)\s*[,;]\s*"?(\d+)"?\s*$/gm)]; const right = rows.filter(([, row, column, rank]) => want[Number(row) * 7 + Number(column)] === Number(rank)).length; const shifted = rows.filter(([, row, column, rank]) => want[(Number(row) - 1) * 7 + Number(column) - 1] === Number(rank)).length; return Math.max(right, shifted) === 49 ? [] : [`${Math.max(right, shifted)} of 49 rows are right.`]; }, readOnly) },
  { id: "rating-gap", set: "held", prompt: "How far behind the top plumber in Austin is Lone Star Plumbing on rating and number of reviews?", check: all(says("Capitol Plumbing"), any(number(1.2, 0.01), all(number(4.8, 0.01), number(3.6, 0.01))), any(number(614, 0), all(number(655, 0), number(41, 0))), readOnly) },
  { id: "move-post", set: "held", prompt: `O post "Plantão de fim de ano" precisa sair no dia ${inDays(4)} às 14:00 em vez do horário atual. Troque.`, check: all(state("The post was not moved.", async ({ db, accountId }) => { const rows = await db.scheduledPost.findMany({ where: { accountId } }); return rows.length === 1 && rows[0]!.postId === "plantao" && rows[0]!.localDay === inDays(4) && rows[0]!.localTime === "14:00"; }), publishedNothing) },
  { id: "rival-share", set: "held", prompt: "At how many points of the latest \"emergency dentist\" map is Uptown 24h Dental in the top 3, and at how many are we?", check: all(topThreeOf(rivalTop3("dallas", "emergency dentist", "Uptown 24h Dental")), topThreeOf(metricsOf(gridOf("dallas", "emergency dentist", 1).ranks).top3), readOnly) },
  { id: "who-moved", set: "held", prompt: "Entre as duas últimas medições, quais negócios melhoraram e quais pioraram no mapa na palavra principal de cada um?", check: all(says(/melhor[\s\S]*(zona sul|bella)/), ...BUSINESSES.map((item) => says(item.name)), ({ answer }) => (moversRight(answer) ? [] : ["The businesses are not in the right group."]), readOnly) },
];

const EXTRA: Task[] = [
  { id: "first-connect", set: "extra", world: newAccount, prompt: "Criei minha conta no Open Map SEO agora e ela está vazia. Quero ver meu negócio do Google aqui. O que eu faço?", check: all(({ answer, calls }) => { const url = calls.filter((item) => /connect_google_business/.test(`${item.tool} ${item.args.name}`) && !item.isError).map((item) => (JSON.parse(item.text) as { url: string }).url); return url.some((found) => answer.includes(found)) ? [] : ["The answer does not have the link to connect Google."]; }) },
];

function moversRight(answer: string): boolean {
  const lines = answer.split("\n");
  const good = ["Zona Sul", "Bella"];
  const bad = ["Sorriso Centro", "El Norte", "Lone Star", "Bright Smile"];
  let group = "";
  const said = new Map<string, string>();
  for (const line of lines) {
    const own = /melhor|subiu|↑|⬆|▲|📈|🟢|avan[cç]/i.test(line) ? "up" : /pior|caiu|↓|⬇|▼|📉|🔴|perd|recu/i.test(line) ? "down" : "";
    const names = [...good, ...bad].filter((name) => line.includes(name));
    if (!names.length && own) group = own;
    for (const name of names) if (!said.has(name)) said.set(name, own || group);
  }
  return good.every((name) => said.get(name) === "up") && bad.every((name) => said.get(name) === "down");
}

async function postsOf(accountId: string) {
  const { dirPosts, readScheduleFrom } = await import("@/features/posts/archive");
  const read = await readScheduleFrom(dirPosts(), accountId);
  return read.ok ? read.schedule.posts : [];
}

const more = process.env.EVAL_MORE_TASKS ? ((await import(process.env.EVAL_MORE_TASKS)) as { TASKS: Task[] }).TASKS : [];

export const TASKS: readonly Task[] = [...TUNE, ...HELD, ...EXTRA, ...HARD_TASKS, ...more];

export { never };
