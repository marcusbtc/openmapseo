"use client";

import { BadgeCheck, Plus, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import type { ServiceIdea } from "./model";
import { useCanWrite } from "@/ui/app/writer";

export function ServiceIdeas({ ideas, onAdd, disabled }: { ideas: readonly ServiceIdea[]; onAdd: (name: string) => void; disabled: boolean }) {
  const canWrite = useCanWrite();
  const ts = useTranslations("app.ofertas.services");
  const locale = useLocale();
  const reason = (idea: ServiceIdea) => {
    if (idea.source === "profile") return ts("ideaProfile");
    if (idea.searches !== null) return ts("ideaSearches", { n: idea.searches.toLocaleString(locale) });
    return idea.below !== null ? ts("ideaBelow", { n: idea.below }) : ts("ideaSearched");
  };
  if (!canWrite) return null;
  return (
    <section className="oml-card" aria-labelledby="sv-ideas">
      <div className="oml-col sv-ideas-head">
        <h2 className="oml-h2" id="sv-ideas">
          {ts("ideasTitle")}
        </h2>
        <p className="oml-s">{ts("ideasText")}</p>
      </div>
      <ul className="sv-ideas">
        {ideas.map((idea) => (
          <li key={idea.name}>
            <span className="oml-tile-icon">
              {idea.source === "profile" ? <BadgeCheck size={16} aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
            </span>
            <span className="sv-idea-text">
              <strong>{idea.name}</strong>
              <span>{reason(idea)}</span>
            </span>
            <button type="button" className="oml-btn2 oml-sm" aria-haspopup="dialog" aria-label={ts("addIdea", { name: idea.name })} onClick={() => onAdd(idea.name)} disabled={disabled}>
              <Plus size={16} aria-hidden="true" />
              {ts("addShort")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
