import { CENTER_REACH_KM } from "@/features/grid/grid-center";

export class AccountApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
  }
}

export type Failed = { ok: false; codigo: string; saldo?: number; pedido?: number; preco?: number; custo?: number };

type Known = { status: number; code: string; message: string; retryAfter?: () => number };

const DEFAULT_RETRY_SECONDS = 60;
const AUDIT_WAIT_SECONDS = 120;

function secondsUntilTomorrow(): number {
  const now = new Date();
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((tomorrow - now.getTime()) / 1000));
}

const invalid = (message: string): Known => ({ status: 400, code: "invalid_params", message });

const NOT_CONFIGURED: Known = { status: 503, code: "not_configured", message: "This server has no data provider configured for this read." };
const WRONG_PHASE: Known = { status: 409, code: "wrong_phase", message: "This step does not fit the item's current phase, or the text sent is not the approved one." };
const NOT_FOUND: Known = { status: 404, code: "not_found", message: "Not found." };
const UNREADABLE: Known = { status: 409, code: "unreadable", message: "The stored data could not be read. Open the screen in the app to fix it." };

const EMAIL_OFF: Known = { status: 503, code: "email_off", message: "This server has no email provider configured." };

const IMAGES_OFF: Known = { status: 503, code: "not_configured", message: "AI images are not configured on this server. A Gemini key in Settings, or GEMINI_API_KEY, turns them on." };

const IMAGE_KNOWN: Record<string, Known> = {
  image_short: invalid("prompt needs a few more words."),
  image_long: invalid("prompt is longer than 1600 characters."),
  image_person: invalid("prompt asks for real or famous people. Describe a scene without them."),
  image_brand: invalid("prompt asks for another company's brand or logo. Describe the image without it."),
  image_text: invalid("prompt asks for an image made of text. Describe a scene and put the words in the post text."),
  image_reference: invalid("One of the photos in reference_urls could not be read, or style is photo and there is no photo to improve."),
  image_logo: invalid("The business has no logo saved. Save one with save_profile_brand first."),
  image_source: invalid("Send prompt, post_id or text."),
  image_blocked: { status: 422, code: "image_blocked", message: "Google's safety filter refused this image. Change the prompt and try again. No credit was spent." },
  image_ia: { status: 502, code: "ai_failed", message: "The image model did not answer. No credit was spent. Try again." },
  image_timeout: { status: 504, code: "ai_timeout", message: "The image model took more than 60 seconds. No credit was spent. Try again." },
  image_store: { status: 503, code: "image_not_saved", message: "The image could not be saved. The server needs a public https address. No credit was spent." },
  image_repeat: { status: 409, code: "already_charged", message: "This idempotency_key was already charged. Send a new one to generate again." },
  image_off: IMAGES_OFF,
  post_imagesOff: IMAGES_OFF,
};

const MORE_KNOWN: Record<string, Known> = {
  ...IMAGE_KNOWN,
  listing_nada: invalid("Send at least one of description, hours, services."),
  descricao_longa: invalid("description is longer than 750 characters."),
  horario_invalido: invalid("hours: each period needs day, opens and closes as HH:MM, and opens must differ from closes."),
  horario_sobreposto: invalid("hours: two periods of the same day overlap."),
  intervalos_demais: invalid("hours: at most 3 periods per day."),
  servico_vazio: invalid("services: every service needs a name."),
  servico_longo: invalid("services: a name is longer than 140 characters."),
  servico_descricao_longa: invalid("services: a description is longer than 300 characters."),
  servico_repetido: invalid("services: two services have the same name."),
  servicos_demais: invalid("services: at most 200 services."),
  servicos_nada: { status: 409, code: "nothing_changed", message: "Every service of the app list is already on Google." },
  foto_tipo: invalid("The file is not a JPEG, PNG or WebP image."),
  foto_tamanho: invalid("The image is empty or larger than the upload limit."),
  foto_pequena: invalid("The photo is smaller than 250 pixels on a side."),
  foto_falhou: { status: 422, code: "unreadable_image", message: "The image could not be read." },
  foto_base: { status: 503, code: "not_configured", message: "This server has no public https address, so Google could not fetch an uploaded photo." },
  logo_grande: invalid("logo_base64 is larger than 5 MB."),
  logo_formato: invalid("logo_base64 is not a JPEG, PNG, WebP or GIF image."),
  referencia_grande: invalid("add_reference_base64 is larger than 5 MB."),
  referencia_formato: invalid("add_reference_base64 is not a JPEG, PNG, WebP or GIF image."),
  referencias_ocupado: { status: 409, code: "in_progress", message: "Another change to these photos is running. Try again." },
  referencias_demais: { status: 409, code: "limit_reached", message: "This business already has every reference photo it can have. Remove one first." },
  marca_estilo: invalid("image_style cannot name other brands, known people or written text."),
  marca_nome: invalid("name needs 2 to 80 characters."),
  marca_cor: invalid("color must be a hex colour such as #1F6FEB."),
  marca_site: invalid("site is not a valid web address."),
  marca_email: invalid("email is not a valid address."),
  agenda_vazio: invalid("emails: add at least one address to turn the schedule on."),
  agenda_invalido: invalid("emails: an address is not valid."),
  agenda_muitos: invalid("emails: too many addresses."),
  agenda_dia: invalid("day must be 1 to 28."),
  agenda_idioma: invalid("language is not supported."),
  envio_semAgenda: { status: 409, code: "no_recipients", message: "The report schedule of this profile has no email address. Save one with save_report_schedule." },
  envio_semRelatorio: NOT_FOUND,
  envio_limite: { status: 429, code: "rate_limited", message: "Limit of 30 report emails per hour. Try again later.", retryAfter: () => 3600 },
  envio_semEmail: EMAIL_OFF,
  envio_falhou: { status: 502, code: "email_failed", message: "The email could not be sent. Try again." },
  bug_curto: invalid("what_happened needs at least 10 characters."),
  bug_longo: invalid("A field is too long."),
  bug_invalido: invalid("The bug report is not valid."),
  webhook_teste_limite: { status: 429, code: "rate_limited", message: "Limit of 10 tests per destination an hour. Try again later.", retryAfter: () => 3600 },
  bug_limite: { status: 429, code: "rate_limited", message: "Limit of 5 bug reports per hour. Try again later.", retryAfter: () => 3600 },
  bug_semEmail: EMAIL_OFF,
  bug_semDestino: { status: 503, code: "not_configured", message: "This server has no email address or Telegram chat for bug reports." },
  bug_falhou: { status: 502, code: "email_failed", message: "The bug report could not be sent. Try again." },
  ja_membro: { status: 409, code: "already_member", message: "This person is already on the team." },
  email_em_uso: { status: 409, code: "email_in_use", message: "This email belongs to another account." },
  sem_clientes: invalid("profile_ids: a restricted role needs at least one profile of this account."),
  ultimo_dono: { status: 409, code: "last_owner", message: "The account needs at least one owner." },
  a_si_mesmo: { status: 409, code: "own_user", message: "A key cannot change or remove the person who created it." },
  sem_conexao: { status: 503, code: "google_not_connected", message: "Google Business Profile is not connected to this account. Connect it in the app under Connections." },
  lista_espere: { status: 429, code: "too_soon", message: "The list was refreshed a moment ago. Try again in a minute.", retryAfter: () => 60 },
  lista_falhou: { status: 502, code: "google_unavailable", message: "Google did not return the business list. Try again." },
  conectar_vazio: invalid("Send name (2 characters or more) or maps_link."),
  conectar_link: invalid("maps_link is not a Google Maps link."),
  extensao_chave: { status: 503, code: "not_configured", message: "This server has no signing key for the Chrome extension." },
  extensao_fechada: { status: 403, code: "forbidden", message: "The Chrome extension opens after the first payment, a monthly plan or pay as you go." },
  sem_vinculo: { status: 409, code: "no_google_link", message: "This profile is not linked to a Google business. Link it in the app under Connections, or pass another profile_id." },
  outro_negocio: { status: 409, code: "other_business", message: "This profile is not the Google business the connection works on. Call set_main_profile with it first." },
  post_image: invalid("image_url must be an https address."),
  webhook_url: invalid("url is not a full http or https address, or it carries a user name, a password or an unusual port."),
  webhook_https: invalid("url must be https on this server."),
  webhook_private: invalid("url points to a private, loopback or link-local network address. Use a public address."),
  webhook_slack: invalid("url must be a Slack incoming webhook address, https://hooks.slack.com/services/..."),
  webhook_discord: invalid("url must be a Discord webhook address, https://discord.com/api/webhooks/..."),
  webhook_dns: invalid("The host of url could not be resolved."),
  webhook_limit: { status: 409, code: "limit_reached", message: "This account already has the most webhook destinations allowed. Delete one first." },
  themes_empty: { status: 422, code: "no_reviews", message: "The profile has no stored reviews with text. Call sync_reviews first. Nothing was charged." },
  themes_off: { status: 503, code: "not_configured", message: "This server has no AI model, or no review reader, for review themes. Nothing was charged." },
  themes_failed: { status: 502, code: "analysis_failed", message: "The AI model could not classify the reviews. The credits were refunded." },
};

const KNOWN: Record<string, Known> = {
  saldo: { status: 402, code: "insufficient_credits", message: "Not enough credits for this read." },
  saldo_insuficiente: { status: 402, code: "insufficient_credits", message: "Not enough credits for this read." },
  sem_perfil: { status: 404, code: "no_profile", message: "No business profile is connected, or the profile id is not in this account." },
  nao_achou: NOT_FOUND,
  nao_achado: NOT_FOUND,
  nao_encontrada: NOT_FOUND,
  nao_encontrado: NOT_FOUND,
  fora: NOT_FOUND,
  pacote: { status: 404, code: "unknown_pack", message: "Unknown plan. list_credit_packs has the plan ids." },
  oferta: invalid("Send plan_id for a monthly plan or amount_usd to pay as you go, not both."),
  assinatura: { status: 409, code: "already_subscribed", message: "This account already has a monthly plan; get_subscription has it. A new plan can start once it ends, and pay as you go (amount_usd) works at any time." },
  sem_plano_mensal: { status: 404, code: "no_subscription", message: "This account has no monthly plan to cancel." },
  plano_nada: invalid("Send at least one field."),
  plano_step: invalid("done_step is not a step of the plan."),
  plano_who: invalid("audience is not supported."),
  plano_type: invalid("business_type does not fit the audience. Send both together."),
  plano_goal: invalid("goal does not fit the audience. Send both together."),
  plano_offer: invalid("keywords: send 1 to 3."),
  plano_city: invalid("city needs 2 characters or more."),
  invalido: invalid("The request is not valid."),
  invalida: invalid("The request is not valid."),
  consulta_invalida: invalid("The search is not valid."),
  termo_vazio: invalid("term is empty."),
  cidade_vazia: invalid("city is empty."),
  pais_invalido: invalid("country is not supported."),
  limite_invalido: invalid("limit is out of range."),
  sem_palavras: invalid("keywords has no usable keyword."),
  sem_buscas: invalid("searches has no usable search."),
  sem_motor: invalid("engines has no supported engine."),
  dominio: invalid("domain is not a valid domain."),
  alvo: invalid("The Google Maps link or keyword does not identify a business for this analysis."),
  nome_vazio: invalid("name is empty."),
  nome_longo: invalid("name is too long."),
  descricao_longa: invalid("description is too long."),
  preco_longo: invalid("price is too long."),
  texto_vazio: invalid("text is empty."),
  texto_longo: invalid("text is too long."),
  cta_invalido: invalid("cta is not supported."),
  cta_url: invalid("cta_url must be an https address for this cta."),
  imagem_url: invalid("image_url must be an https address."),
  post_id: invalid("id needs 2 to 40 lowercase letters, digits or hyphens."),
  post_tipo: invalid("kind is not supported."),
  post_titulo: invalid("title is empty or too long."),
  post_texto: invalid("text is empty or too long."),
  post_dia: invalid("day is not a calendar day in the form YYYY-MM-DD."),
  post_cta: invalid("cta_url must be an https address for this cta_kind."),
  post_hora: invalid("The time is not valid."),
  post_idRepetido: { status: 409, code: "duplicate", message: "A post with this id already exists." },
  post_reabrirAntes: { status: 409, code: "wrong_phase", message: "The post is approved. Call reopen_post before changing it." },
  post_aprovarAntes: WRONG_PHASE,
  post_fora: NOT_FOUND,
  post_fuso: invalid("time_zone is not a valid IANA time zone, for example America/Sao_Paulo."),
  post_short: invalid("topic needs a few more words."),
  post_long: invalid("topic is longer than 300 characters."),
  post_nonsense: invalid("topic does not read as a post topic. Describe a real update, offer or event of the business."),
  post_refused: { status: 422, code: "ai_refused", message: "The AI will not write a post about this topic. Describe a real update, offer or event of the business. No credit was spent." },
  post_ia: { status: 502, code: "ai_failed", message: "The AI draft failed. No credit was spent. Try again." },
  post_off: { status: 503, code: "not_configured", message: "AI writing is not configured on this server." },
  post_repeat: { status: 409, code: "already_charged", message: "This idempotency_key was already charged. Send a new one to write again." },
  post_days: invalid("No free day on the chosen weekdays in the next 120 days."),
  post_calendar: UNREADABLE,
  post_google: { status: 503, code: "google_not_connected", message: "Google Business Profile is not connected to this account. Connect it in the app under Connections before scheduling." },
  post_passado: invalid("time must be at least a few minutes from now in the chosen time zone."),
  post_longe: invalid("The publish time must be within the next year."),
  post_ocupado: { status: 409, code: "in_progress", message: "The post is being published right now. Read it again in a minute." },
  post_publicado: { status: 409, code: "wrong_phase", message: "The post is already on Google. Call reopen_post before scheduling it again." },
  post_sem_agendamento: { status: 409, code: "wrong_phase", message: "The post has no schedule to cancel." },
  post_otherBusiness: { status: 409, code: "other_business", message: "The calendar post belongs to another business. Send its own profile_id, or leave profile_id out." },
  fase: WRONG_PHASE,
  fase_errada: WRONG_PHASE,
  confirmar: { status: 409, code: "confirmation_failed", message: "The request was not confirmed or its price changed. Read the action again and retry." },
  repetida: { status: 409, code: "already_charged", message: "This idempotency_key was already charged. Send a new one to read again." },
  cheio: { status: 409, code: "list_full", message: "The list is full." },
  ilegivel: UNREADABLE,
  conta: UNREADABLE,
  em_andamento: { status: 409, code: "in_progress", message: "This read is already running. Retry with the same idempotency_key." },
  sem_acesso: NOT_CONFIGURED,
  config: NOT_CONFIGURED,
  indisponivel: NOT_CONFIGURED,
  kw_provedor: NOT_CONFIGURED,
  sem_assinatura: { status: 503, code: "not_configured", message: "This server's data provider plan does not include this read. No credit was spent." },
  kw_limite: { status: 429, code: "daily_limit", message: "The daily limit of keyword research for this account was reached. Try again tomorrow.", retryAfter: secondsUntilTomorrow },
  kw_base: { status: 409, code: "research_first", message: "Run the same research without more first. No credit was spent." },
  kw_local: { status: 422, code: "no_location", message: "The place was not found for keyword research." },
  espera: { status: 429, code: "too_soon", message: "This was run a moment ago. Wait two minutes and try again.", retryAfter: () => AUDIT_WAIT_SECONDS },
  sem_cobranca: { status: 503, code: "billing_off", message: "This server does not sell credits." },
  sem_permissao: { status: 403, code: "forbidden", message: "This account cannot run this read." },
  api: { status: 502, code: "provider_failed", message: "The data provider failed. No credit was spent. Try again." },
  busca: { status: 502, code: "provider_failed", message: "The search failed. No credit was spent. Try again." },
  demorou: { status: 504, code: "provider_timeout", message: "The data provider took too long. No credit was spent. Try again in a minute." },
  ia: { status: 502, code: "ai_failed", message: "The AI draft failed. The credit was returned. Try again." },
  fora_do_ar: { status: 502, code: "site_unreachable", message: "The website did not answer." },
  site_bloqueado: {
    status: 422,
    code: "site_blocks_bots",
    message: "The website refuses automated visits, so its pages could not be read. Nothing was scored and nothing was charged. Ask whoever runs the site to allow the OpenMapSEO-Audit user agent, then run the audit again.",
  },
  sem_leitura: { status: 502, code: "site_unreadable", message: "The website's home page answered with an error or an empty page, so nothing was scored." },
  endereco: { status: 422, code: "site_not_allowed", message: "The profile's website address cannot be audited." },
  outro_perfil: { status: 422, code: "profile_mismatch", message: "Google returned a different business for this profile." },
  sem_local: { status: 422, code: "no_location", message: "The profile has no location on the map." },
  center_too_far: { status: 422, code: "center_too_far", message: `The grid centre is more than ${CENTER_REACH_KM} km from the business. Move it closer, or leave center out to centre the grid on the business. No credit was spent.` },
  sem_segmento: { status: 422, code: "no_category", message: "The profile has no category." },
  sem_cidade: { status: 422, code: "no_city", message: "The profile has no city." },
  sem_site: { status: 422, code: "no_website", message: "The profile has no website of its own." },
  sem_place_id: { status: 422, code: "no_place_id", message: "The profile has no Google Place ID." },
  sem_concorrente: { status: 404, code: "unknown_competitor", message: "This competitor is not in the latest competitor read, or it has no website. get_keyword_gap lists the options." },
  sem_nap: { status: 422, code: "no_name", message: "The profile has no name to check." },
  vazio: { status: 422, code: "no_results", message: "The search found no results." },
  g_token: { status: 503, code: "google_not_connected", message: "Google Business Profile is not connected to this account, or the connection dropped. Connect it in the app under Connections." },
  g_permissao: { status: 403, code: "google_forbidden", message: "The connected Google account may not do this on this business." },
  g_escopo: { status: 403, code: "google_forbidden", message: "The Google connection lacks the permission for this read. Reconnect it in the app." },
  g_api_desligada: { status: 503, code: "google_api_off", message: "The Google API for this is turned off for this server." },
  g_limite: { status: 429, code: "google_rate_limited", message: "Google is limiting requests. Try again later." },
  g_recusado: { status: 422, code: "google_rejected", message: "Google rejected the content." },
  g_nao_encontrado: { status: 404, code: "not_found", message: "Google did not find this item on the connected business." },
  g_indisponivel: { status: 502, code: "google_unavailable", message: "Google did not answer. Try again." },
  g_nada_mudou: { status: 409, code: "nothing_changed", message: "The content is the same as what is already on Google." },
  g_sem_categoria: { status: 422, code: "no_category", message: "The business has no category on Google." },
  g_servicos_bloqueados: { status: 422, code: "not_editable", message: "Google does not allow services on this business." },
  g_nao_editavel: { status: 422, code: "not_editable", message: "Google does not allow editing this item." },
  ...MORE_KNOWN,
};

export function errorBody(error: AccountApiError): { code: string; status: number; message: string; retryAfterSeconds?: number } {
  return { code: error.code, status: error.status, message: error.message, ...(error.retryAfterSeconds === null ? {} : { retryAfterSeconds: error.retryAfterSeconds }) };
}

export const INTERNAL_ERROR = new AccountApiError(500, "internal", "Something failed on our side. Try again.");

export function failure(result: Failed): AccountApiError {
  const known = (Object.hasOwn(KNOWN, result.codigo) ? KNOWN[result.codigo] : undefined) ?? { status: 422, code: "failed", message: "The read could not be completed." };
  const balance = typeof result.saldo === "number" ? ` Balance: ${result.saldo}.` : "";
  const needed = typeof result.pedido === "number" ? ` Needed: ${result.pedido}.` : typeof result.preco === "number" ? ` Needed: ${result.preco}.` : typeof result.custo === "number" ? ` Needed: ${result.custo}.` : "";
  const retryAfter = known.status === 429 ? (known.retryAfter?.() ?? DEFAULT_RETRY_SECONDS) : null;
  return new AccountApiError(known.status, known.code, `${known.message}${balance}${needed}`, retryAfter);
}
