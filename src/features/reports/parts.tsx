import Link from "@/ui/app/link";
import type { ReactNode } from "react";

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
