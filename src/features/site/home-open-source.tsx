import { getTranslations } from "next-intl/server";

import { OPEN_SOURCE_POINTS, selfHostCommands } from "@/features/site/home-content";
import Link from "@/features/site/local-link";

export async function HomeOpenSource({ repo }: { repo: string }) {
  const t = await getTranslations("site.home");
  return (
    <section className="home-open-source band" aria-labelledby="home-open-source-title">
      <div className="home-open-source-text">
        <span className="band-kicker">{t("openBadge")}</span>
        <h2 id="home-open-source-title">{t("openTitle")}</h2>
        <p>{t("openLede")}</p>
        <ul>
          {OPEN_SOURCE_POINTS.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <div className="home-actions home-actions-start">
          <a className="btn-solid" href={repo}>
            {t("openCode")}
          </a>
          <Link className="btn-line" href="/docs/self-host">
            {t("openGuide")}
          </Link>
        </div>
      </div>
      <div className="code-window">
        <div className="code-window-bar" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>terminal</span>
        </div>
        <pre className="home-open-source-terminal" aria-label={t("openTerminal")}>
          <code>
            {selfHostCommands(repo).map((command) => (
              <span key={command}>
                <span aria-hidden="true">$ </span>
                {command}
                {"\n"}
              </span>
            ))}
          </code>
        </pre>
      </div>
    </section>
  );
}
