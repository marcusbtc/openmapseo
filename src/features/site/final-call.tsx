import Link from "@/features/site/local-link";

import { DotPair } from "@/features/site/dot-field";

export function FinalCall({
  title,
  note,
  primary,
  secondary,
  secondaryHref,
}: {
  title: string;
  note?: string | null;
  primary: string;
  secondary: string;
  secondaryHref: string;
}) {
  return (
    <section className="final-call band" aria-labelledby="final-call-title">
      <DotPair seed={41} width={260} height={360} />
      <h2 id="final-call-title">{title}</h2>
      {note ? <p className="final-call-note">{note}</p> : null}
      <div className="home-actions">
        <Link className="btn-solid" href="/signup">
          {primary}
        </Link>
        <Link className="btn-line" href={secondaryHref}>
          {secondary}
        </Link>
      </div>
    </section>
  );
}
