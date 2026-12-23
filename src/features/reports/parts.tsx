import Link from "@/ui/app/link";
import type { ReactNode } from "react";

export function MapTile({
  rotulo,
  valor,
  nota,
  vazio,
  texto = false,
  icon,
  accent = false,
}: {
  rotulo: string;
  valor?: ReactNode;
  nota: ReactNode;
  vazio?: string;
  texto?: boolean;
  icon?: ReactNode;
  accent?: boolean;
}) {
  const withoutValue = valor === undefined || valor === null;
  return (
    <div className="oml-tile oml-phone-compact" data-accent={accent ? "true" : undefined}>
      {icon ? (
        <div className="oml-tile-head">
          <p className="oml-s">{rotulo}</p>
          <span className="oml-tile-icon" aria-hidden="true">
            {icon}
          </span>
        </div>
      ) : (
        <p className="oml-s">{rotulo}</p>
      )}
      {withoutValue ? (
        <p className="oml-num cx-report-value" data-empty="">
          <span aria-hidden="true">—</span>
          <span className="cx-only-reader">{vazio}</span>
        </p>
      ) : (
        <p className="oml-num cx-report-value" data-text={texto ? "" : undefined}>
          {valor}
        </p>
      )}
      <p className="oml-s">{nota}</p>
    </div>
  );
}

function ComingSoonBadge({ children }: { children: ReactNode }) {
  return <span className="oml-chip cx-report-badge">{children}</span>;
}

export function ComingSoonNotice({ badge, titulo, texto, children }: { badge: string; titulo: string; texto: ReactNode; children?: ReactNode }) {
  return (
    <section className="oml-empty" data-soon="">
      <ComingSoonBadge>{badge}</ComingSoonBadge>
      <h2 className="oml-h3">{titulo}</h2>
      <p className="oml-p">{texto}</p>
      {children}
    </section>
  );
}

export function EmptyCard({ titulo, texto, acao }: { titulo: string; texto: ReactNode; acao?: { href: string; rotulo: string; principal?: boolean } }) {
  return (
    <section className="oml-empty">
      <h2 className="oml-h3">{titulo}</h2>
      <p className="oml-s">{texto}</p>
      {acao ? (
        <Link href={acao.href} className={acao.principal ? "oml-btn" : "oml-btn2 oml-sm"}>
          {acao.rotulo}
        </Link>
      ) : null}
    </section>
  );
}

export function ButtonLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="oml-btn2 oml-sm">
      {children}
    </Link>
  );
}

export function CardTop({ id, titulo, nivel = 3, icon, children }: { id?: string; titulo: string; nivel?: 2 | 3; icon?: ReactNode; children?: ReactNode }) {
  const Heading = nivel === 2 ? "h2" : "h3";
  return (
    <div className="oml-row oml-sp">
      <Heading id={id} className={nivel === 2 ? "oml-h2" : "oml-h3"}>
        {icon ? (
          <span className="oml-section-title">
            <span className="oml-section-icon" aria-hidden="true">
              {icon}
            </span>
            <span>{titulo}</span>
          </span>
        ) : (
          titulo
        )}
      </Heading>
      {children}
    </div>
  );
}
