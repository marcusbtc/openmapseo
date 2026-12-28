import { Globe } from "lucide-react";
import type { ReactNode } from "react";

import { BANDS } from "./board";
import { placeSites, RINGS, type OrbitSite } from "./orbit";
import type { Backlink } from "./read";
import { linkAnchor, type DomainTexts } from "./texts";

const percent = (value: number) => `${value.toFixed(2)}%`;
const place = ({ x, y }: OrbitSite) => ({ left: percent(x), top: percent(y) });

function Stage({ name, spokes = [], children }: { name?: string; spokes?: readonly OrbitSite[]; children?: ReactNode }) {
  return (
    <div className="dom-stage">
      <svg className="dom-rings" aria-hidden="true">
        {BANDS.map((band) => (
          <ellipse key={band} cx="50%" cy="50%" rx={percent(RINGS[band] * 50)} ry={percent(RINGS[band] * 50)} data-band={band} />
        ))}
        {spokes.map((site) => (
          <line key={site.link.domain} x1="50%" y1="50%" x2={percent(site.x)} y2={percent(site.y)} />
        ))}
      </svg>
      <span className="dom-center">
        <span className="dom-center-mark">
          <Globe size={22} strokeWidth={1.8} aria-hidden="true" />
        </span>
        {name ? <span className="dom-center-name">{name}</span> : null}
      </span>
      {children}
    </div>
  );
}

export function LinkOrbit({ domain, links, total, t }: { domain: string; links: readonly Backlink[]; total: number; t: DomainTexts }) {
  const { named, dots } = placeSites(links);
  return (
    <section className="dom-orbit" aria-label={t("orbitLabel", { domain })}>
      <Stage name={links.length ? undefined : domain} spokes={named}>
        {dots.map((site) => (
          <span key={site.link.domain} className="dom-dot" data-band={site.band} style={place(site)} title={`${site.link.domain} · ${site.link.strength ?? 0}`} aria-hidden="true" />
        ))}
        {named.map((site, index) => (
          <a key={site.link.domain} className="dom-site" href={`#${linkAnchor(index)}`} data-band={site.band} style={place(site)} title={site.link.domain}>
            <span className="dom-strength" data-band={site.band}>
              {site.link.strength ?? 0}
            </span>
            <span className="dom-site-name">{site.link.domain}</span>
          </a>
        ))}
      </Stage>
      <p className="dom-quiet">{links.length === 0 ? t("orbitEmpty") : total > links.length ? t("orbitSome", { shown: links.length, total }) : t("orbitHint")}</p>
    </section>
  );
}

export function OrbitGuide({ domain, t }: { domain: string; t: DomainTexts }) {
  return (
    <section className="oml-hero oml-hero-solo dom-hero dom-guide" aria-labelledby="dom-guide-title">
      <h2 className="dom-guide-title" id="dom-guide-title">
        {t("guideTitle")}
      </h2>
      <Stage name={domain}>
        {BANDS.map((band) => (
          <span key={band} className="dom-ring-name" data-band={band} style={{ top: percent(50 - RINGS[band] * 50) }}>
            {t(`bands.${band}`)}
          </span>
        ))}
      </Stage>
      <p className="dom-quiet">{t("orbitHint")}</p>
    </section>
  );
}
