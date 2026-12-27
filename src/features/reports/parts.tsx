import Link from "@/ui/app/link";
import type { ReactNode } from "react";

export function EmptyCard({ title, text, action }: { title: string; text: ReactNode; action?: { href: string; label: string; principal?: boolean } }) {
  return (
    <section className="oml-empty">
      <h2 className="oml-h3">{title}</h2>
      <p className="oml-s">{text}</p>
      {action ? (
        <Link href={action.href} className={action.principal ? "oml-btn" : "oml-btn2 oml-sm"}>
          {action.label}
        </Link>
      ) : null}
    </section>
  );
}
