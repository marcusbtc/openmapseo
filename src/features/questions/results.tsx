import { answerParagraphs } from "@/features/ai-overview/answer-text";
import Link from "@/ui/app/link";

import { questionsAddress } from "./address";
import type { QuestionsTexts } from "./intent-hero";
import { QuestionList } from "./question-list";
import type { Page } from "./read";
import type { RecentSearch, SavedSearch } from "./store";

function PageLink({ page: { url, domain }, text }: { page: Page; text: string }) {
  if (!url) return <span>{text}</span>;
  return (
    <a className="qs-link" href={url} target="_blank" rel="noopener noreferrer nofollow" title={domain}>
      {text}
    </a>
  );
}

function Searches({ searches, country, t }: { searches: readonly string[]; country: string; t: QuestionsTexts }) {
  return (
    <section className="oml-card" aria-labelledby="qs-searches">
      <div className="qs-title">
        <h2 className="oml-h2" id="qs-searches">
          {t("searchesTitle")}
        </h2>
        <p className="oml-p">{t(searches.length ? "searchesText" : "searchesNone")}</p>
      </div>
      {searches.length ? (
        <ul className="qs-searches">
          {searches.map((text) => (
            <li key={text}>
              <Link className="qs-search" href={questionsAddress(text, country)}>
                {text}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function GoogleAnswer({ answer, t }: { answer: SavedSearch["reading"]["answer"]; t: QuestionsTexts }) {
  return (
    <section className="oml-card" aria-labelledby="qs-google">
      <h2 className="oml-h2" id="qs-google">
        {t("answerTitle")}
      </h2>
      {answer ? (
        <>
          <div className="qs-google-text">
            {answerParagraphs(answer.text, "").map(({ pieces }, index) => (
              <p key={index}>{pieces.map(({ text, strong }, at) => (strong ? <strong key={at}>{text}</strong> : text))}</p>
            ))}
          </div>
          {answer.sources.length ? (
            <div className="qs-sources">
              <h3 className="oml-h3">{t("answerSources")}</h3>
              <ul className="qs-domains">
                {answer.sources.map((source) => (
                  <li key={source.domain}>
                    <PageLink page={source} text={source.domain} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <p className="oml-p">{t("answerNone")}</p>
      )}
    </section>
  );
}

function FirstPages({ pages, t }: { pages: readonly Page[]; t: QuestionsTexts }) {
  if (!pages.length) return null;
  return (
    <section className="oml-card" aria-labelledby="qs-pages">
      <div className="qs-title">
        <h2 className="oml-h2" id="qs-pages">
          {t("pagesTitle")}
        </h2>
        <p className="oml-p">{t("pagesText")}</p>
      </div>
      <ol className="qs-pages">
        {pages.map((page, index) => (
          <li key={`${page.url}-${index}`}>
            <span className="qs-place">{index + 1}</span>
            <div>
              <PageLink page={page} text={page.title ?? page.domain} />
              <span className="oml-s">{page.domain}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function QuestionResults({ search: { subject, country, reading }, t }: { search: SavedSearch; t: QuestionsTexts }) {
  return (
    <>
      <div className="qs-pair">
        <section className="oml-card" aria-labelledby="qs-list">
          {reading.questions.length ? (
            <QuestionList key={`${country}-${subject}`} questions={reading.questions} country={country} />
          ) : (
            <>
              <h2 className="oml-h2" id="qs-list">
                {t("questionsNoneTitle")}
              </h2>
              <p className="oml-p">{t("questionsNone")}</p>
            </>
          )}
        </section>
        <Searches searches={reading.searches} country={country} t={t} />
      </div>
      <div className="qs-pair qs-even">
        <GoogleAnswer answer={reading.answer} t={t} />
        <FirstPages pages={reading.pages} t={t} />
      </div>
    </>
  );
}

export function RecentSearches({ recent, nameOf, day, t }: { recent: readonly RecentSearch[]; nameOf: (country: string) => string; day: Intl.DateTimeFormat; t: QuestionsTexts }) {
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("recentTitle")}</summary>
      <ul className="qs-recent">
        {recent.map(({ subject, country, readAt }) => (
          <li key={`${country}-${subject}`}>
            <Link className="qs-link" href={questionsAddress(subject, country)}>
              {subject}
            </Link>
            <span className="oml-s">
              {nameOf(country)} · {day.format(readAt)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
