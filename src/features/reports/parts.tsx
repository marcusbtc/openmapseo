import Link from "@/ui/app/link";
import type { ReactNode } from "react";

export function EmptyCard({ titulo: title, texto: text, acao: action }: { titulo: string; texto: ReactNode; acao?: { href: string; rotulo: string; principal?: boolean } }) {
  return (
    <section className="oml-empty">
      <h2 className="oml-h3">{title}</h2>
      <p className="oml-s">{text}</p>
      {action ? (
        <Link href={action.href} className={action.principal ? "oml-btn" : "oml-btn2 oml-sm"}>
          {action.rotulo}
        </Link>
      ) : null}
    </section>
  );
}
