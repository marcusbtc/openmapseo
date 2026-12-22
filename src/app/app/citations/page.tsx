import { AlertTriangle, BookOpen, Building2, CheckCircle2, ExternalLink, MapPin, Phone, PlusCircle, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";

import { CopyButton } from "@/ui/app/copy-button";
import { EmptyCard, MapTile, CardTop } from "@/features/reports/parts";
import { VerifyNow, type VerifyTexts } from "@/features/citations/check-now";
import { PrimaryPicker } from "@/features/businesses/main-business";
import { CitationTabs } from "@/features/citation-tracker/tabs";
import { auth } from "@/platform/auth/auth";
import { currentScope } from "@/features/team/scope";
import { sees } from "@/features/team/roles";
import { readCitationsState } from "@/features/citations/store";
import { CHECK_TTL_MIN, CITATION_STATE_ATTR, type Citation, type NapBase } from "@/features/citations/check";
import { screenTitle } from "@/demo/health";
import { quote } from "@/features/gbp/prices";
import { prisma } from "@/platform/db/prisma";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import "@/features/citations/citations.css";
import "@/features/businesses/businesses.css";

import { setPrimaryAction } from "@/features/businesses/actions";
import { context } from "@/platform/app-context";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("citations")) } };
}

type T = Awaited<ReturnType<typeof getTranslations<"app.citations">>>;

function Header({ t, children }: { t: T; children?: ReactNode }) {
  return (
    <PageHeader title={t("title")} lede={t("lede")}>
      <CitationTabs current="check" />
      {children}
    </PageHeader>
  );
}

function verifyTexts(t: T, balance: number, lastCheck: string | null): VerifyTexts {
  return {
    botao: lastCheck ? t("checkAgain") : t("checkNow"),
    custo: t("cost", { credits: quote("citacoes") }),
    saldo: t("balance", { balance }),
    ultima: lastCheck ? t("lastCheck", { when: lastCheck }) : null,
    checking: t("checking"),
    topUp: t("topUp"),
    feito: t("done", { found: "{achadas}", mismatched: "{divergentes}" }),
    repetido: t("repeated", { min: CHECK_TTL_MIN }),
    erroSaldo: t("errorBalance", { balance: "{saldo}" }),
    erroSemAcesso: t("errorNoAccess"),
    erroApi: t("errorApi"),
    erroInvalido: t("errorInvalid"),
    erroSemPerfil: t("errorNoProfile"),
  };
}

function napToCopy(nap: NapBase): string {
  return [nap.name, nap.address, nap.phone].filter(Boolean).join("\n");
}

const MARK_ATTR = { sim: "yes", nao: "no", talvez: "maybe" } as const;

function Brand({ ok, rotulo }: { ok: "sim" | "nao" | "talvez"; rotulo: string }) {
  return (
    <span className="cit-mark" data-ok={MARK_ATTR[ok]}>
      <span aria-hidden="true">{ok === "sim" ? "✓" : ok === "nao" ? "✗" : "?"}</span>
      <span className="cx-only-reader">{rotulo}</span>
    </span>
  );
}

function CitationRow({ c, t }: { c: Citation; t: T }) {
  const tel = c.phone === "confere" ? "sim" : c.phone === "diferente" ? "nao" : "talvez";
  return (
    <tr>
      <th scope="row">
        <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="cit-link">
          {c.directoryName}
        </a>
        <span className="oml-s cit-title">{c.title}</span>
      </th>
      <td>
        <Brand ok={c.name ? "sim" : "nao"} rotulo={c.name ? t("matches") : t("differs")} />
      </td>
      <td>
        <Brand ok={c.address === "confere" ? "sim" : "talvez"} rotulo={c.address === "confere" ? t("matches") : t("notConfirmed")} />
      </td>
      <td>
        <Brand ok={tel} rotulo={tel === "sim" ? t("matches") : tel === "nao" ? t("differs") : t("notConfirmed")} />
      </td>
      <td>
        <span className="oml-chip cit-state" data-state={CITATION_STATE_ATTR[c.state]}>
          {t(`state.${c.state}`)}
        </span>
        <span className="oml-s cit-source">{t(c.source === "pagina" ? "sourcePage" : "sourceSnippet")}</span>
      </td>
    </tr>
  );
}

export default async function CitationsPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [t, locale] = await Promise.all([getTranslations("app.citations"), getLocale()]);

  if (!c.accountId) {
    return (
      <div className="oml-page">
        <Header t={t} />
        <EmptyCard titulo={t("noAccountTitle")} texto={t("noAccountText")} acao={{ href: "/login", rotulo: t("signIn"), principal: true }} />
      </div>
    );
  }

  const state = await readCitationsState(c.accountId);
  if (!state.perfil || !state.nap) {
    return (
      <div className="oml-page">
        <Header t={t} />
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      </div>
    );
  }

  const { perfil, nap, saldo, checks } = state;
  const [session, comGoogle] = await Promise.all([auth(), prisma.connectedAccount.count({ where: { accountId: c.accountId, network: "GOOGLE_BUSINESS" } })]);
  const role = session?.user?.role;
  const latest = checks[0] ?? null;
  const data = (d: Date) => dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" }).format(d);
  const r = latest?.result ?? null;
  const divergent = r ? r.citations.filter((x) => x.state === "divergente").length : 0;

  const scope = await currentScope();
  return (
    <div className="oml-page">
      <Header t={t}>
        <PrimaryPicker options={state.perfis.filter((p) => sees(scope?.perfis ?? null, p.id))} atual={perfil.id} swap={setPrimaryAction} podeEditar={role === "CLIENT_ADMIN" || role === "SUPER_ADMIN"} comGoogle={comGoogle > 0} />
      </Header>

      <section className="oml-card cit-nap" aria-labelledby="cit-nap">
        <CardTop id="cit-nap" titulo={t("napTitle")} nivel={2} icon={<Building2 size={15} strokeWidth={1.85} />}>
          <CopyButton text={napToCopy(nap)} label={t("copyNap")} />
        </CardTop>
        <dl className="cit-nap-list">
          <div>
            <dt className="oml-s">
              <Building2 size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>{t("name")}</span>
            </dt>
            <dd>{nap.name}</dd>
          </div>
          <div>
            <dt className="oml-s">
              <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>{t("address")}</span>
            </dt>
            <dd>{nap.address ?? <span className="oml-bad">{t("missingAddress")}</span>}</dd>
          </div>
          <div>
            <dt className="oml-s">
              <Phone size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>{t("phone")}</span>
            </dt>
            <dd className="oml-mono">{nap.phone ?? <span className="oml-bad">{t("missingPhone")}</span>}</dd>
          </div>
        </dl>
        {r && latest ? <VerifyNow t={verifyTexts(t, saldo, data(latest.feitaEm))} /> : null}
      </section>

      {!r || !latest ? (
        <section className="oml-empty">
          <p className="oml-p">{t("noCheckText")}</p>
          <VerifyNow t={verifyTexts(t, saldo, null)} />
        </section>
      ) : (
        <>
          <div className="oml-g3">
            <MapTile rotulo={t("foundLabel")} valor={r.citations.length} nota={t("foundNote", { total: r.totalDirectories })} icon={<CheckCircle2 size={15} strokeWidth={1.85} />} accent />
            {r.consistency === null ? null : <MapTile rotulo={t("consistencyLabel")} valor={`${r.consistency}%`} nota={t("consistencyNote")} icon={<ShieldCheck size={15} strokeWidth={1.85} />} />}
            <MapTile rotulo={t("divergentLabel")} valor={divergent} nota={t("divergentNote")} icon={<AlertTriangle size={15} strokeWidth={1.85} />} />
          </div>

          <section className="oml-card cx-report-card-table" aria-labelledby="cit-fichas">
            <CardTop id="cit-fichas" titulo={t("listingsTitle")} nivel={2} icon={<BookOpen size={15} strokeWidth={1.85} />} />
            {r.citations.length === 0 ? (
              <p className="oml-s">{t("listingsEmpty")}</p>
            ) : (
              <div className="oml-t-scroll" role="region" aria-label={t("listingsTitle")} tabIndex={0}>
                <table className="oml-t oml-t-min-m oml-t-rowhead oml-t-open">
                  <thead>
                    <tr>
                      <th scope="col">{t("colDirectory")}</th>
                      <th scope="col">{t("name")}</th>
                      <th scope="col">{t("address")}</th>
                      <th scope="col">{t("phone")}</th>
                      <th scope="col">{t("colState")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.citations.map((x) => (
                      <CitationRow key={x.directory} c={x} t={t} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {r.missing.length > 0 ? (
            <section className="oml-card" aria-labelledby="cit-faltando">
              <CardTop id="cit-faltando" titulo={t("missingTitle")} nivel={2} icon={<PlusCircle size={15} strokeWidth={1.85} />}>
                <span className="oml-s">{t("missingCount", { n: r.missing.length })}</span>
              </CardTop>
              <p className="oml-s">{t("missingText")}</p>
              <ul className="cit-missing">
                {r.missing.map((f) => (
                  <li key={f.directory}>
                    <a href={f.signupUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("openSignup", { name: f.name })}>
                      <span>{f.name}</span>
                      <ExternalLink size={14} strokeWidth={1.75} className="cit-ext-icon" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {checks.length > 1 ? (
            <details className="oml-fold oml-fold-box">
              <summary>{t("historyTitle")}</summary>
              <ul className="cit-history">
                {checks.map((v) => (
                  <li key={v.feitaEm.toISOString()} className="oml-li oml-sp">
                    <span>{data(v.feitaEm)}</span>
                    <span className="oml-s">
                      {t("historyLine", {
                        found: v.result.citations.length,
                        total: v.result.totalDirectories,
                        consistency: v.result.consistency ?? 0,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}

      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
      </details>
    </div>
  );
}
