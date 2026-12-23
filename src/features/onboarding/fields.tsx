"use client";

import { Building2, ChartNoAxesColumn, Globe, MapPin, MapPinned, Search, ShoppingBag, Sparkles, Star, Store, TrendingUp, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { goalText, keywordOptions, type QuizTranslate } from "./copy";
import { AUDIENCES, goalsFor, isShop, MAX_KEYWORDS, settle, typesFor, type AnswerError, type Answers, type Audience, type Goal, type QuizStep } from "./quiz";

export type FieldProps = { draft: Answers; change: (draft: Answers) => void; error: AnswerError | null; t: QuizTranslate };

const AUDIENCE_ICONS: Record<Audience, LucideIcon> = { own: Store, many: MapPinned, shop: ShoppingBag, agency: Building2 };
const GOAL_ICONS: Record<Goal, LucideIcon> = { lead: Search, rank: TrendingUp, reviews: Star, ai: Sparkles, nearby: MapPin, rivals: ChartNoAxesColumn, site: Globe };

export const ERROR_ID = "qz-error";
export const TITLE_ID = "qz-title";

function Choice({ name, value, checked, onPick, title, sub, Icon }: { name: string; value: string; checked: boolean; onPick: () => void; title: string; sub?: string; Icon?: LucideIcon }) {
  return (
    <label className="oml-tile oml-choice oml-choice-row qz-option">
      <input type="radio" className="qz-radio" name={name} value={value} checked={checked} onChange={onPick} />
      {Icon ? (
        <span className="qz-icon" aria-hidden="true">
          <Icon size={18} strokeWidth={1.75} />
        </span>
      ) : null}
      <span className="qz-option-text">
        <span className="qz-option-title">{title}</span>
        {sub ? <span className="qz-option-sub">{sub}</span> : null}
      </span>
      <span className="qz-mark" aria-hidden="true" />
    </label>
  );
}

function Choices({ error, compact = false, children }: { error: AnswerError | null; compact?: boolean; children: React.ReactNode }) {
  return (
    <fieldset className={compact ? "qz-options qz-options-compact" : "qz-options"} aria-labelledby={TITLE_ID} aria-describedby={error ? ERROR_ID : undefined}>
      {children}
    </fieldset>
  );
}

function WhoFields({ draft, change, error, t }: FieldProps) {
  return (
    <Choices error={error}>
      {AUDIENCES.map((audience) => (
        <Choice key={audience} name="audience" value={audience} checked={draft.audience === audience} onPick={() => change(settle(draft, { ...draft, audience }))} title={t(`audiences.${audience}.title`)} sub={t(`audiences.${audience}.sub`)} Icon={AUDIENCE_ICONS[audience]} />
      ))}
    </Choices>
  );
}

function TypeFields({ draft, change, error, t }: FieldProps) {
  return (
    <Choices error={error} compact>
      {typesFor(draft).map((type) => (
        <Choice key={type} name="type" value={type} checked={draft.businessType === type} onPick={() => change(settle(draft, { ...draft, businessType: type }))} title={t(`types.${type}.name`)} />
      ))}
    </Choices>
  );
}

function GoalFields({ draft, change, error, t }: FieldProps) {
  return (
    <Choices error={error}>
      {goalsFor(draft).map((goal) => (
        <Choice key={goal} name="goal" value={goal} checked={draft.goal === goal} onPick={() => change({ ...draft, goal })} {...goalText(goal, draft, t)} Icon={GOAL_ICONS[goal]} />
      ))}
    </Choices>
  );
}

function OfferFields({ draft, change, error, t }: FieldProps) {
  const options = keywordOptions(draft, t);
  const [typed, setTyped] = useState(() => draft.keywords.filter((keyword) => !options.includes(keyword)).join(", "));
  const picked = draft.keywords.filter((keyword) => options.includes(keyword));
  const update = (chosen: string[], text: string) => {
    const written = text.split(",").map((keyword) => keyword.trim()).filter(Boolean);
    change({ ...draft, keywords: [...chosen, ...written] });
  };
  const extra = draft.keywords.length - MAX_KEYWORDS;
  const full = extra >= 0;
  const state = extra > 0 ? "over" : full ? "full" : draft.keywords.length ? "some" : "empty";
  return (
    <>
      {options.length ? (
        <fieldset className="qz-chips" aria-labelledby={TITLE_ID} aria-describedby={error ? ERROR_ID : undefined}>
          {options.map((option) => {
            const checked = picked.includes(option);
            return (
              <label key={option} className="qz-chip">
                <input type="checkbox" className="qz-radio" checked={checked} disabled={full && !checked} onChange={() => update(checked ? picked.filter((keyword) => keyword !== option) : [...picked, option], typed)} />
                {option}
              </label>
            );
          })}
        </fieldset>
      ) : null}
      <label className="oml-lb">
        <span>{t(options.length ? "field.otherKeyword" : "field.keywords")}</span>
        <input
          className="oml-in"
          name="keywords"
          value={typed}
          maxLength={260}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ERROR_ID : undefined}
          onChange={(event) => {
            setTyped(event.target.value);
            update(picked, event.target.value);
          }}
        />
      </label>
      <p className="oml-s" role="status">
        {t("picked", { state, n: draft.keywords.length, max: MAX_KEYWORDS, extra })}
      </p>
    </>
  );
}

type TextKey = "businessName" | "city" | "site" | "mapsLink";
const TEXT_LIMITS: Record<TextKey, number> = { businessName: 120, city: 60, site: 200, mapsLink: 2000 };
const TEXT_ERRORS: Record<TextKey, AnswerError> = { businessName: "name", city: "city", site: "site", mapsLink: "link" };

function TextField({ field, label, draft, change, error, autoComplete }: FieldProps & { field: TextKey; label: string; autoComplete: string }) {
  const invalid = error === TEXT_ERRORS[field] || (field === "mapsLink" && error === "name");
  return (
    <label className="oml-lb">
      <span>{label}</span>
      <input
        className="oml-in"
        name={field}
        value={draft[field]}
        maxLength={TEXT_LIMITS[field]}
        inputMode={field === "site" || field === "mapsLink" ? "url" : undefined}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? ERROR_ID : undefined}
        onChange={(event) => change({ ...draft, [field]: event.target.value })}
      />
    </label>
  );
}

function CityFields(props: FieldProps) {
  return <TextField {...props} field="city" label={props.t("field.city", { area: "place" })} autoComplete="address-level2" />;
}

function ShopFields(props: FieldProps) {
  const { draft, change, t } = props;
  return (
    <>
      <TextField {...props} field="businessName" label={t("field.shopName")} autoComplete="organization" />
      <div className="qz-pair">
        <TextField {...props} field="site" label={t("field.site")} autoComplete="url" />
        <TextField {...props} field="city" label={t("field.mainCity")} autoComplete="address-level2" />
      </div>
      <fieldset className="qz-options qz-options-pair">
        <legend>{t("field.storefront")}</legend>
        <Choice name="storefront" value="no" checked={!draft.storefront} onPick={() => change({ ...draft, storefront: false })} title={t("field.storefrontNo")} />
        <Choice name="storefront" value="yes" checked={draft.storefront} onPick={() => change({ ...draft, storefront: true })} title={t("field.storefrontYes")} />
      </fieldset>
      <p className="oml-s">{t("shopNote")}</p>
    </>
  );
}

function CompanyFields(props: FieldProps) {
  const { draft, t } = props;
  const [byLink, setByLink] = useState(Boolean(draft.mapsLink));
  if (isShop(draft)) return <ShopFields {...props} />;
  const swap = () => {
    props.change({ ...draft, mapsLink: "" });
    setByLink(!byLink);
  };
  return (
    <>
      {byLink ? (
        <TextField {...props} field="mapsLink" label={t("field.mapsLink")} autoComplete="off" />
      ) : (
        <>
          <TextField {...props} field="businessName" label={t("field.name")} autoComplete="organization" />
          <TextField {...props} field="city" label={t("field.city", { area: draft.businessType === "home" ? "served" : "place" })} autoComplete="address-level2" />
        </>
      )}
      <button type="button" className="oml-btn3 qz-swap" onClick={swap}>
        {t(byLink ? "useName" : "useLink")}
      </button>
    </>
  );
}

const FIELDS: Record<QuizStep, (props: FieldProps) => React.ReactNode> = { who: WhoFields, type: TypeFields, offer: OfferFields, goal: GoalFields, city: CityFields, company: CompanyFields };

export function StepFields({ step, ...props }: FieldProps & { step: QuizStep }) {
  const Fields = FIELDS[step];
  return <Fields {...props} />;
}
