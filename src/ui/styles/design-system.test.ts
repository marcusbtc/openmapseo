import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { PROTECTED_FIELDS } from "@/platform/google-business/location-fields";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const owner = "src/ui/styles/oml.css";

function walk(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" || entry.name === "node_modules" ? [] : walk(path, keep);
    return keep(entry.name) ? [relative(root, path).split("\\").join("/")] : [];
  });
}

const read = (file: string) => readFileSync(join(root, file), "utf8");
const cssFiles = walk(join(root, "src"), (name) => name.endsWith(".css")).sort();
const codeFiles = walk(join(root, "src"), (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)).sort();
const code = codeFiles.map((file) => ({ file, text: read(file) }));
const siteFiles = walk(join(root, "site/src"), (name) => /\.(astro|ts)$/.test(name));
const allCode = [...code.map((entry) => entry.text), ...siteFiles.map(read)].join("\n");

type Rule = { selector: string; body: string; line: number };

function rules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const found: Rule[] = [];
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const scan = (start: number, end: number) => {
    let segment = start;
    for (let i = start; i < end; i += 1) {
      if (text[i] === "}" || text[i] === ";") segment = i + 1;
      if (text[i] !== "{") continue;
      let depth = 0;
      let close = i;
      for (; close < end; close += 1) {
        if (text[close] === "{") depth += 1;
        else if (text[close] === "}" && --depth === 0) break;
      }
      const prelude = text.slice(segment, i).trim();
      if (prelude.startsWith("@")) {
        if (!/^@(-\w+-)?keyframes\b/i.test(prelude)) scan(i + 1, close);
      } else found.push({ selector: prelude, body: text.slice(i + 1, close), line: lineAt(segment + text.slice(segment, i).search(/\S/)) });
      i = close;
      segment = close + 1;
    }
  };
  scan(0, text.length);
  return found;
}

function splitSelectors(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const c of selector) {
    if (c === "(" || c === "[") depth += 1;
    if (c === ")" || c === "]") depth -= 1;
    if (c === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += c;
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

function lastCompound(selector: string): string {
  let depth = 0;
  let cut = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const c = selector[i];
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    else if (depth === 0 && /[\s>+~]/.test(c)) cut = i + 1;
  }
  return selector.slice(cut).replace(/\[[^\]]*\]/g, "");
}

const classNames = (selector: string) => [...selector.replace(/\[[^\]]*\]/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
const wholeWord = (name: string) => new RegExp(`(?<![\\w-])${name.replace(/[-]/g, "\\-")}(?![\\w-])`);

const templateFamilies: Record<string, { prefix: string; file: string }> = {
  "ins-stage--0": { prefix: "ins-stage--${", file: "src/features/insights/goal-funnel.tsx" },
  "ins-stage--1": { prefix: "ins-stage--${", file: "src/features/insights/goal-funnel.tsx" },
  "ins-stage--2": { prefix: "ins-stage--${", file: "src/features/insights/goal-funnel.tsx" },
  "ins-stage--meta": { prefix: "ins-stage--${", file: "src/features/insights/goal-funnel.tsx" },
  "oml-r1": { prefix: "oml-${", file: "src/features/organic-rank/rank-table.tsx" },
  "oml-r2": { prefix: "oml-${", file: "src/features/organic-rank/rank-table.tsx" },
  "oml-r3": { prefix: "oml-${", file: "src/features/organic-rank/rank-table.tsx" },
  "oml-r4": { prefix: "oml-${", file: "src/features/organic-rank/rank-table.tsx" },
  "rp-r1": { prefix: "rp-${", file: "src/features/reports/shared-sections.tsx" },
  "rp-r2": { prefix: "rp-${", file: "src/features/reports/shared-sections.tsx" },
  "rp-r3": { prefix: "rp-${", file: "src/features/reports/shared-sections.tsx" },
  "rp-r4": { prefix: "rp-${", file: "src/features/reports/shared-sections.tsx" },
};

const hooksWithoutRule = ["cx-pre-analysis-receipt", "payg", "primary"];

const appShellPieces = ["cx-nav-item", "cx-account-button", "cx-account-menu", "cx-business-button", "cx-business-menu", "cx-business-empty"];

const portugueseStateWords = [
  "sim", "nao", "talvez", "bom", "ruim", "aviso", "neutro", "alto", "alta", "baixo", "baixa", "critico", "hoje", "semana",
  "feito", "vez", "depois", "falta", "parcial", "desconhecido", "sobe", "desce", "topo", "meio", "fundo", "fora", "facil",
  "media", "dificil", "novidade", "oferta", "evento", "inicio", "fim", "uso", "caiu", "consistente", "divergente",
  "incompleta", "rascunho", "publicado", "agendado", "erro", "sucesso", "atencao", "falha", "vazio", "cheio",
];

const portugueseHookWords = [
  "tela", "agir", "mais", "fechados", "exemplo", "historico", "ler", "resumo", "sem", "leitura", "perfil", "conectado", "conexao",
  "resultado", "tabela", "cartao", "descricao", "digitado", "ficha", "fotos", "horario", "nota", "preenchido", "detalhes",
  "avaliacoes", "categorias", "postagens", "rodou", "cliente", "convidar", "convites", "membros", "permissao", "grade", "previa",
  "primeira", "principal", "seletor", "novo", "editar", "botao", "servicos", "dados", "reivindicado", "categoria", "telefone",
  "horario", "endereco", "capa", "atributos", "busca", "celular", "computador", "cidade", "pais", "todas",
];

const wordsOf = (value: string) => value.split(/[-_\s]+|(?=[A-Z])/).map((word) => word.toLowerCase());
const isPortuguese = (value: string) => wordsOf(value).some((word) => portugueseStateWords.includes(word) || portugueseHookWords.includes(word));

const mappedHooks = ["data-field", "data-item", "data-origin", "data-keywords-filter"];
const englishDomainHooks = [{ file: "src/features/profile-protection/detail.tsx", hook: "data-field", expression: "change.field", values: PROTECTED_FIELDS }];

describe("design system: shared pieces stay shared", () => {
  it("finds the stylesheets and the code", () => {
    assert.ok(cssFiles.length > 20 && codeFiles.length > 100);
    assert.ok(cssFiles.includes(owner));
  });

  it("no stylesheet but oml.css restyles an oml-* class; add a modifier to oml.css instead", () => {
    const problems: string[] = [];
    for (const file of cssFiles.filter((f) => f !== owner)) {
      for (const rule of rules(read(file))) {
        for (const selector of splitSelectors(rule.selector)) {
          const shared = classNames(lastCompound(selector)).filter((name) => name.startsWith("oml-"));
          if (shared.length) problems.push(`${file}:${rule.line} ${selector} restyles ${shared.join(", ")}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("only oml.css and the public site define a pear button", () => {
    const pear = /background(-color)?:\s*var\(--(color-accent|oml-accent)\)/;
    const height = /min-height:\s*var\(--control-height\)/;
    const problems = cssFiles
      .filter((file) => file !== owner && !file.startsWith("src/features/site/"))
      .flatMap((file) => rules(read(file)).filter((rule) => pear.test(rule.body) && height.test(rule.body)).map((rule) => `${file}:${rule.line} ${rule.selector}`));
    assert.deepEqual(problems, []);
  });

  it("no app stylesheet builds a look-alike of a shared piece; use the oml-* piece or add a modifier to oml.css", () => {
    const outsideApp = new Set([owner, ...cssFiles.filter((file) => file.startsWith("src/features/site/")), "src/features/access/access.css", "src/features/reports/shared-report.css", "src/features/grid/share.css"]);
    const own = new Map<string, { where: string; body: string }[]>();
    for (const file of cssFiles.filter((f) => !outsideApp.has(f))) {
      for (const rule of rules(read(file))) {
        for (const selector of splitSelectors(rule.selector)) {
          const subject = lastCompound(selector.replace(/:(not|is|where|has)\([^)]*\)/g, ""));
          for (const name of classNames(subject).filter((c) => !c.startsWith("oml-"))) {
            own.set(name, [...(own.get(name) ?? []), { where: `${file}:${rule.line}`, body: rule.body }]);
          }
        }
      }
    }
    const declared = (body: string, ...properties: string[]) =>
      [...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)].filter((m) => properties.includes(m[1])).map((m) => m[2].trim());
    const radius = (value: string) => {
      const px = /^(\d+(?:\.\d+)?)px/.exec(value);
      if (px) return Number(px[1]);
      if (/radius-(card|tile)/.test(value)) return 16;
      if (/radius-control/.test(value)) return 10;
      if (/radius-pill/.test(value)) return 999;
      return 0;
    };
    const problems: string[] = [];
    for (const [name, found] of own) {
      const body = found.map((f) => f.body).join(";");
      const background = declared(body, "background", "background-color").join(" ");
      const hasBackground = background !== "" && !/^(none|transparent|inherit)$/.test(background);
      const border = declared(body, "border", "border-top", "border-width", "border-style", "border-color").join(" ");
      const hasBorder = border !== "" && !/\b(none|0)\b/.test(border);
      const hasPadding = declared(body, "padding", "padding-top", "padding-inline", "padding-block").length > 0;
      const radii = declared(body, "border-radius").map(radius);
      const piece = /(empty|vazio)/.test(name)
        ? "empty state (oml-empty)"
        : /(notice|aviso|banner|-note\b|-nota\b)/.test(name) && (hasBackground || declared(body, "color").length)
          ? "notice (oml-notice)"
          : /(table|tabela)/.test(name) || (declared(body, "overflow-x").length && /(scroll|wrap|rolo|rolagem)/.test(name))
            ? "table (table.oml-t in oml-t-scroll)"
            : /(input|entrada|campo|field)(-|$)/.test(name) && (hasBorder || declared(body, "font-size").length)
              ? "field (oml-in)"
              : /(--color-accent\)|--oml-accent|#d1e231|accent\b)/.test(background) && !background.includes("soft") && hasPadding
                ? "primary button (oml-btn)"
                : /(btn|button|botao)(-|$)/.test(name) && (hasBorder || hasBackground)
                  ? "secondary button (oml-btn2)"
                  : radii.some((r) => r >= 12 && r < 100) && hasBackground && hasBorder && hasPadding
                    ? "card (oml-card, oml-tile, oml-soft)"
                    : null;
      if (piece && !appShellPieces.includes(name)) problems.push(`.${name} (${found[0].where}) looks like the shared ${piece}`);
    }
    assert.deepEqual(problems, []);
    for (const name of appShellPieces) assert.ok(own.has(name), `${name} is gone; remove it from appShellPieces`);
  });

  it("every app table sits in oml-t-scroll, so a wide table scrolls instead of widening the page", () => {
    const stacksOnPhones = ["src/features/insights/profile-insights.tsx"];
    const problems: string[] = [];
    for (const { file, text } of code.filter((entry) => entry.file.endsWith(".tsx") && !stacksOnPhones.includes(entry.file))) {
      const lines = text.split("\n");
      lines.forEach((line, index) => {
        if (line.includes('<table className="oml-t') && !lines.slice(Math.max(0, index - 3), index).some((before) => before.includes("oml-t-scroll"))) problems.push(`${file}:${index + 1}`);
      });
    }
    assert.deepEqual(problems, []);
  });

  it("the site and the sign-in pages share one display title size", () => {
    assert.match(read("src/ui/styles/tokens.css"), /--text-display:\s*clamp\(40px, 3\.9vw, 56px\);/);
    assert.match(read("src/features/access/access.css"), /\.ac-title \{[^}]*font-size: var\(--text-display\)/);
    assert.match(read("src/features/site/styles/base.css"), /\.showcase :is\(h1, \.h1\) \{[^}]*font-size: var\(--text-display\)/);
    assert.deepEqual(cssFiles.filter((file) => file !== "src/ui/styles/tokens.css" && /clamp\(40px, 3\.9vw, 56px\)/.test(read(file))), []);
  });
});

describe("design system: one token layer", () => {
  const declared = new Map<string, string[]>();
  for (const file of cssFiles) {
    for (const rule of rules(read(file))) {
      for (const match of rule.body.matchAll(/(?:^|;|\s)(--[\w-]+)\s*:/g)) {
        const list = declared.get(match[1]) ?? [];
        list.push(`${file}:${rule.line}`);
        declared.set(match[1], list);
      }
    }
  }

  it("the sign-in and report pages read tokens directly, with no alias layer", () => {
    assert.deepEqual([...declared.keys()].filter((name) => /^--(ac|rp|bolt)-/.test(name)), []);
  });

  it("an app or site alias exists only to be re-pinned in another context; otherwise use the token", () => {
    const single = [...declared.entries()].filter(([name, where]) => /^--(cx|s)-/.test(name) && where.length < 2).map(([name, where]) => `${name} (${where[0]})`);
    assert.deepEqual(single, []);
  });
});

describe("design system: no dead CSS", () => {
  const defined = new Map<string, string>();
  for (const file of cssFiles) {
    for (const rule of rules(read(file))) {
      for (const selector of splitSelectors(rule.selector)) {
        for (const name of classNames(selector)) if (!defined.has(name)) defined.set(name, `${file}:${rule.line}`);
      }
    }
  }

  it("every class in a stylesheet is used by the code", () => {
    const dead: string[] = [];
    for (const [name, where] of defined) {
      if (wholeWord(name).test(allCode)) continue;
      const family = templateFamilies[name];
      if (family && read(family.file).includes(family.prefix)) continue;
      dead.push(`${name} (${where})`);
    }
    assert.deepEqual(dead, []);
  });

  it("every static class name in the markup has a rule, apart from the listed hooks", () => {
    const missing = new Set<string>();
    for (const { file, text } of code.filter((entry) => entry.file.endsWith(".tsx"))) {
      for (const match of text.matchAll(/className="([^"]+)"/g)) {
        for (const name of match[1].split(/\s+/)) {
          if (name && !defined.has(name) && !hooksWithoutRule.includes(name)) missing.add(`${name} (${file})`);
        }
      }
    }
    assert.deepEqual([...missing], []);
  });

  it("each listed hook is still in the code and still has no rule", () => {
    for (const hook of hooksWithoutRule) {
      assert.match(allCode, wholeWord(hook), hook);
      assert.ok(!defined.has(hook), `${hook} now has a rule; remove it from hooksWithoutRule`);
    }
  });
});

describe("design system: English state values", () => {
  it("attribute selectors in CSS use English values", () => {
    const problems: string[] = [];
    for (const file of cssFiles) {
      for (const rule of rules(read(file))) {
        for (const match of rule.selector.matchAll(/\[(data-[\w-]+)\s*[~|^$*]?=\s*"?([^\]"]+)"?\]/g)) {
          const words = match[2].split(/[-_\s]+/);
          if (words.some((word) => portugueseStateWords.includes(word))) problems.push(`${file}:${rule.line} [${match[1]}="${match[2]}"]`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("data-* hook values written in the markup are English", () => {
    const problems: string[] = [];
    for (const { file, text } of code.filter((entry) => entry.file.endsWith(".tsx"))) {
      for (const match of text.matchAll(/\b(data-[\w-]+)="([^"]*)"/g)) {
        if (isPortuguese(match[2])) problems.push(`${file} ${match[1]}="${match[2]}"`);
      }
      for (const match of text.matchAll(/\b(data-[\w-]+)=\{([^{}]*)\}/g)) {
        const produced = match[2].replace(/(?:===|!==)\s*"[^"]*"|"[^"]*"\s*(?:===|!==)/g, "");
        for (const literal of produced.matchAll(/"([^"]*)"/g)) {
          if (isPortuguese(literal[1])) problems.push(`${file} ${match[1]}={… "${literal[1]}" …}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("the state maps hand English values to the markup", () => {
    const maps = [
      ["src/ui/state/state.ts", "STATE_ATTR"],
      ["src/features/home/model.ts", "PRIORITY_ATTR"],
      ["src/features/posts/model.ts", "POST_KIND_ATTR"],
      ["src/features/citations/check.ts", "CITATION_STATE_ATTR"],
      ["src/app/app/site-audit/page.tsx", "CHECK_STATE_ATTR"],
      ["src/features/health/screen.tsx", "ITEM_ATTR"],
      ["src/features/health/screen.tsx", "ORIGIN_ATTR"],
      ["src/features/profile/card.tsx", "FIELD_ATTR"],
      ["src/features/insights/profile-insights.tsx", "ORIGIN_ATTR"],
      ["src/features/keywords/list.tsx", "FILTER_ATTR"],
      ["src/features/keywords/screen.tsx", "ORIGIN_ATTR"],
    ] as const;
    for (const [file, name] of maps) {
      const body = new RegExp(`${name}[^=]*=\\s*\\{([^}]*)\\}`).exec(read(file))?.[1];
      assert.ok(body, `${file} lost ${name}`);
      const values = [...body.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]);
      assert.ok(values.length >= 2, `${name} has too few values`);
      for (const value of values) assert.ok(!isPortuguese(value), `${name} maps to ${value}`);
    }
  });

  it("data-field, data-item, data-origin and data-keywords-filter render through an English map, never the stored value", () => {
    const problems: string[] = [];
    const found: string[] = [];
    const allowed = (file: string, hook: string, expression: string) =>
      /^(?:\w+ \? )?[A-Z][A-Z_]*_ATTR\[[\w.]+\](?: : undefined)?$/.test(expression) || englishDomainHooks.some((entry) => entry.file === file && entry.hook === hook && entry.expression === expression);
    for (const { file, text } of code.filter((entry) => entry.file.endsWith(".tsx"))) {
      const hooks = mappedHooks.join("|");
      for (const match of text.matchAll(new RegExp(`\\b(${hooks})=\\{([^{}]*)\\}`, "g"))) {
        found.push(`${file} ${match[1]}`);
        if (!allowed(file, match[1], match[2].trim())) problems.push(`${file} ${match[1]}={${match[2]}}`);
      }
      for (const match of text.matchAll(new RegExp(`"(${hooks})":\\s*([^,}]+)`, "g"))) {
        found.push(`${file} ${match[1]}`);
        const expression = match[2].trim();
        if (!/^"[^"]*"$/.test(expression) && !allowed(file, match[1], expression)) problems.push(`${file} "${match[1]}": ${expression}`);
      }
    }
    assert.deepEqual(problems, []);
    assert.ok(found.length >= 6, found.join("\n"));
    for (const entry of englishDomainHooks) {
      assert.match(read(entry.file), new RegExp(`${entry.hook}=\\{${entry.expression.replace(".", "\\.")}\\}`), `${entry.file} no longer renders ${entry.expression}`);
      assert.deepEqual(entry.values.filter(isPortuguese), [], `${entry.expression} has Portuguese values`);
    }
  });
});
