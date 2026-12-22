"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import type { NetworkInfo } from "@/features/connections/catalog";

function GuideMedia({ src, caption, stepNumber }: { src?: string; caption?: string; stepNumber: number }) {
  const t = useTranslations("app.guiaToken");
  if (!src) return null;
  const label = caption ?? t("step", { n: stepNumber });
  return (
    <figure className="cx-guide-figure">
      {/\.(mp4|webm)$/i.test(src) ? (
        <video className="cx-guide-media" src={src} controls muted playsInline preload="metadata" aria-label={label} />
      ) : (
        <a href={src} target="_blank" rel="noopener noreferrer" className="cx-guide-media-link" aria-label={t("fullScreenshot", { text: label })}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="cx-guide-media" src={src} alt="" loading="lazy" decoding="async" width={1600} height={1067} />
        </a>
      )}
      <figcaption className="cx-guide-caption">{label}</figcaption>
    </figure>
  );
}

export function GuideSteps({ steps }: { steps: NetworkInfo["guide"] }) {
  const t = useTranslations("app.guiaToken");
  return (
    <ol className="cx-guide-steps">
      {steps.map((step, index) => (
        <li key={step.title} className="cx-guide-step">
          <span className="cx-guide-num" aria-hidden="true">
            {index + 1}
          </span>
          <div className="cx-guide-step-text">
            <p className="cx-guide-step-title">
              <span className="cx-only-reader">{t("stepPrefix", { n: index + 1 })} </span>
              {step.title}
            </p>
            <p className="cx-guide-step-desc">{step.body}</p>
            {step.link ? (
              <a href={step.link.url} target="_blank" rel="noopener noreferrer" className="oml-btn2 oml-sm cx-guide-link">
                {step.link.label}
                <ArrowUpRight size={15} strokeWidth={2.2} aria-hidden="true" />
                <span className="cx-only-reader"> {t("newTab")}</span>
              </a>
            ) : null}
          </div>
          <GuideMedia src={step.media} caption={step.caption} stepNumber={index + 1} />
        </li>
      ))}
    </ol>
  );
}
