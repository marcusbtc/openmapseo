import type { AiTexts } from "./texts";
import { leadingSources, leadingVoices, type Answer } from "./visibility";

type Share = { name: string; href?: string; tag?: string; answers: number; you: boolean };

function ShareBars({ id, title, lede, empty, shares, count, t }: { id: string; title: string; lede: string; empty: string; shares: Share[]; count: number; t: AiTexts }) {
  return (
    <section className="oml-card" aria-labelledby={id}>
      <div className="ai-title">
        <h2 id={id} className="oml-h2">
          {title}
        </h2>
        <p className="oml-s">{lede}</p>
      </div>
      {shares.length ? (
        <ul className="ai-shares">
          {shares.map((share) => (
            <li key={share.name} data-you={share.you ? "true" : undefined}>
              <span className="ai-share-name">
                {share.href ? (
                  <a href={share.href} target="_blank" rel="noopener noreferrer nofollow">
                    {share.name}
                  </a>
                ) : (
                  share.name
                )}
                {share.tag ? <span className="oml-s">{share.tag}</span> : null}
              </span>
              <span className="ai-share-count">{t("answerCount", { n: share.answers })}</span>
              <span className="ai-share-bar" aria-hidden="true">
                <i style={{ width: `${(share.answers / count) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-p">{empty}</p>
      )}
    </section>
  );
}

const answeredOf = (answers: readonly Answer[]) => answers.filter((answer) => answer.mark !== "silent").length;

export function VoiceShares({ answers, business, t }: { answers: Answer[]; business: string; t: AiTexts }) {
  const total = answeredOf(answers);
  const shares = leadingVoices(answers, business).map((voice) => ({ name: voice.you ? t("voiceYou", { name: voice.name }) : voice.name, answers: voice.answers, you: voice.you }));
  return <ShareBars id="ai-voices" title={t("voiceTitle")} lede={t("voiceLede", { total })} empty={t("voiceNone")} shares={shares} count={total} t={t} />;
}

export function SourceShares({ answers, site, t }: { answers: Answer[]; site: string | null; t: AiTexts }) {
  const shares = leadingSources(answers, site).map(({ domain, answers: count, yours }) => ({ name: domain, href: `https://${domain}`, tag: yours ? t("sourcesYours") : undefined, answers: count, you: yours }));
  return <ShareBars id="ai-sources" title={t("sourcesTitle")} lede={t("sourcesLede")} empty={t("sourcesNone")} shares={shares} count={answeredOf(answers)} t={t} />;
}
