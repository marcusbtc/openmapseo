import { Copy } from "lucide-react";
import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown, { type Components, type ExtraProps } from "react-markdown";
import { createCssVariablesTheme, createHighlighterCoreSync, type HighlighterCore, type ShikiTransformer } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import bash from "shiki/langs/bash.mjs";
import javascript from "shiki/langs/javascript.mjs";
import json from "shiki/langs/json.mjs";

import { ProtectedEmail } from "./protected-email";

export type ProseHeading = { level: 2 | 3; id: string; text: string };

export type ProseLabels = { copy: string; copied: string };

export type RenderedProse = { html: string; headings: ProseHeading[]; code: boolean };

type Language = { grammar: string; name: string };

const LANGUAGES: Record<string, Language> = {
  js: { grammar: "javascript", name: "JavaScript" },
  javascript: { grammar: "javascript", name: "JavaScript" },
  bash: { grammar: "bash", name: "Bash" },
  sh: { grammar: "bash", name: "Bash" },
  json: { grammar: "json", name: "JSON" },
};

const PLAIN: Language = { grammar: "text", name: "" };

const THEME_NAME = "site";

const THEME = createCssVariablesTheme({ name: THEME_NAME, variablePrefix: "--code-" });

const LINE_CLASS: ShikiTransformer = {
  line(node) {
    node.properties.class = "code-line";
  },
};

const MAILTO = "mailto:";

const CACHE_LIMIT = 100;

const cache = new Map<string, RenderedProse>();

let highlighter: HighlighterCore | null = null;

function highlight(code: string, grammar: string): string {
  highlighter ??= createHighlighterCoreSync({ themes: [THEME], langs: [bash, javascript, json], engine: createJavaScriptRegexEngine() });
  return highlighter.codeToHtml(code, { lang: grammar, theme: THEME_NAME, transformers: [LINE_CLASS] });
}

function plainText(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => (typeof child === "string" || typeof child === "number" ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? plainText(child.props.children) : ""))
    .join("");
}

function slugOf(text: string): string {
  const slug = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

function codeOf(node: ExtraProps["node"]): { text: string; language: Language } {
  const element = node?.children.find((child) => child.type === "element");
  const classes = element?.type === "element" ? element.properties.className : undefined;
  const fence = (Array.isArray(classes) ? classes : []).map(String).find((name) => name.startsWith("language-"))?.slice("language-".length);
  const text = element?.type === "element" ? element.children.map((child) => (child.type === "text" ? child.value : "")).join("") : "";
  return { text: text.replace(/\n$/, ""), language: (fence && LANGUAGES[fence]) || PLAIN };
}

function components(labels: ProseLabels, headings: ProseHeading[], used: Map<string, number>, onCode: () => void): Components {
  const heading = (level: 2 | 3) =>
    function Heading({ children }: { children?: ReactNode }) {
      const text = plainText(children);
      const base = slugOf(text);
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      const id = seen ? `${base}-${seen + 1}` : base;
      headings.push({ level, id, text });
      const Tag = level === 2 ? "h2" : "h3";
      return (
        <Tag id={id} className="prose-heading">
          <a href={`#${id}`}>{children}</a>
        </Tag>
      );
    };
  return {
    h2: heading(2),
    h3: heading(3),
    a: ({ href, children }) => (href?.startsWith(MAILTO) ? <ProtectedEmail address={href.slice(MAILTO.length)} /> : <a href={href}>{children}</a>),
    pre: ({ node }) => {
      const { text, language } = codeOf(node);
      onCode();
      return (
        <div className="code-block">
          <div className="code-head">
            <span className="code-language">{language.name}</span>
            <button type="button" className="code-copy" data-copied={labels.copied} hidden>
              <Copy size={14} aria-hidden="true" />
              <span>{labels.copy}</span>
            </button>
          </div>
          <div className="code-body" dangerouslySetInnerHTML={{ __html: highlight(text, language.grammar) }} />
        </div>
      );
    },
  };
}

export function renderProse(markdown: string, labels: ProseLabels): RenderedProse {
  const key = `${labels.copy}\u0000${labels.copied}\u0000${markdown}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const headings: ProseHeading[] = [];
  let code = false;
  const html = renderToStaticMarkup(
    <div className="prose-body">
      <Markdown components={components(labels, headings, new Map(), () => (code = true))}>{markdown}</Markdown>
    </div>,
  );
  const rendered = { html, headings, code };
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, rendered);
  return rendered;
}
