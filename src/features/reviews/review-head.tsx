import type { ReactNode } from "react";

import { Stars } from "@/features/home/charts";

import styles from "./review-head.module.css";

function initial(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}

export function ReviewHead({ author, stars, starsLabel, meta, lead, children }: { author: string; stars: number; starsLabel: string; meta: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.head}>
      {lead}
      <span className="oml-av" aria-hidden="true">
        {initial(author)}
      </span>
      <div className={styles.who}>
        <h2 className="oml-h3">{author}</h2>
        <span className={styles.meta}>
          <Stars rating={stars} aria={starsLabel} />
          <span className="oml-s">{meta}</span>
        </span>
      </div>
      {children ? <div className={styles.marks}>{children}</div> : null}
    </div>
  );
}
