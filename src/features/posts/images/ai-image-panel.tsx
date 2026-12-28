"use client";

import { Hammer, Package, Sparkles, Store, Tag, Wand2, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { generatePostImageAction } from "../actions";
import type { WritingLanguage } from "../ai-writer";
import { FollowedPhotos } from "./followed-photos";
import { IMAGE_RECIPES, IMAGE_REFERENCES_MAX, IMAGE_SUBJECT_MAX, isRealPhoto, PHOTO_RECIPE, type ImageRecipe } from "./image-recipes";
import type { ImageStudioSetup } from "../calendar/use-post-calendar";
import { useWork } from "@/ui/state/use-work";

export type AiImageSetup = ImageStudioSetup & { subject: string; language: WritingLanguage; startOpen: boolean };

type Message = { tone: "ok" | "bad"; text: string };

const ICONS: Record<ImageRecipe, LucideIcon> = { auto: Sparkles, work: Hammer, place: Store, product: Package, offer: Tag, photo: Wand2 };

export function AiImagePanel({ profileId, setup, current, disabled, errorText, onUse, onClose }: { profileId: string | null; setup: AiImageSetup; current: string | null; disabled: boolean; errorText: (code: string) => string; onUse: (url: string) => void; onClose: () => void }) {
  const { price, logoUrl, references, library, subject: suggested, language } = setup;
  const t = useTranslations("app.calendario.aiImage");
  const id = useId();
  const [recipe, setRecipe] = useState<ImageRecipe>("auto");
  const [typed, setTyped] = useState<string | null>(null);
  const [wish, setWish] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [followed, setFollowed] = useState(references);
  const [improved, setImproved] = useState<string | null>(null);
  const [logo, setLogo] = useState(logoUrl !== null);
  const [made, setMade] = useState<string[]>([]);
  const [shown, setShown] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, start] = useWork();

  const improving = recipe === PHOTO_RECIPE;
  const photos = [...new Set([...(current && isRealPhoto(current) ? [current] : []), ...added, ...references])];
  const chosen = improving ? [improved ?? photos[0]].filter(Boolean) : followed.filter((url) => photos.includes(url));
  const subject = improving ? wish : (typed ?? suggested);
  const images = [...new Set([...made, ...library.map((image) => image.url)])];
  const blocked = disabled || pending;
  const ready = improving ? chosen.length > 0 : subject.trim().length > 0;

  function toggle(url: string) {
    if (improving) return setImproved(url);
    setFollowed(chosen.includes(url) ? chosen.filter((item) => item !== url) : [...chosen, url]);
  }

  function add(url: string) {
    setAdded((now) => [url, ...now]);
    setImproved(url);
    if (!improving) setFollowed([...chosen, url]);
  }

  function generate() {
    setMessage(null);
    start(async () => {
      const answer = await generatePostImageAction({ profileId, subject, language, recipe, references: chosen, logo: logo && logoUrl !== null });
      if (!answer.ok) return setMessage({ tone: "bad", text: answer.error });
      setMade((now) => [answer.url, ...now]);
      setShown(answer.url);
      setMessage({ tone: "ok", text: t("charged", { credits: answer.charged }) });
    });
  }

  function use(url: string) {
    onUse(url);
    setMessage({ tone: "ok", text: t("used") });
  }

  return (
    <section className="pi-studio" aria-labelledby={`${id}-title`} data-ai-image="">
      <div className="oml-row oml-sp">
        <h4 id={`${id}-title`} className="oml-h3">
          {t("title")}
        </h4>
        <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={onClose}>
          {t("close")}
        </button>
      </div>
      <div className="pi-recipes" role="group" aria-label={t("recipeLabel")}>
        {IMAGE_RECIPES.map((key) => {
          const Icon = ICONS[key];
          return (
            <button key={key} type="button" className="pi-recipe" aria-pressed={recipe === key} disabled={blocked} onClick={() => setRecipe(key)} data-recipe={key}>
              <Icon size={20} aria-hidden="true" />
              {t(`recipe.${key}`)}
            </button>
          );
        })}
      </div>
      <label className="oml-lb">
        {t(improving ? "wishLabel" : "subjectLabel")}
        <textarea className="oml-in" rows={3} maxLength={IMAGE_SUBJECT_MAX} value={subject} placeholder={t(improving ? "wishPlaceholder" : "subjectPlaceholder")} disabled={blocked} onChange={(event) => (improving ? setWish : setTyped)(event.target.value)} />
      </label>
      <FollowedPhotos photos={photos} chosen={chosen} max={IMAGE_REFERENCES_MAX} single={improving} disabled={blocked} errorText={errorText} onToggle={toggle} onAdd={add} />
      {logoUrl ? (
        <label className="pi-logo">
          <input type="checkbox" checked={logo} disabled={blocked} onChange={(event) => setLogo(event.target.checked)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- stored upload */}
          <img src={logoUrl} alt="" />
          <span>{t("logo")}</span>
        </label>
      ) : null}
      <div className="oml-row ap-actions">
        <button type="button" className="oml-btn2" disabled={blocked || !ready} aria-busy={pending} onClick={generate} data-ai-image-generate="">
          {pending ? t("generating") : t(made.length ? "retry" : "generate", { credits: price })}
        </button>
        <span className="oml-hint">{t("each", { credits: price })}</span>
      </div>
      <p className={message ? "oml-notice" : "cx-only-reader"} data-tone={message?.tone} role={message?.tone === "bad" ? "alert" : "status"} aria-live="polite">
        {message?.text ?? ""}
      </p>
      {shown ? (
        <figure className="pi-result">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt={t("resultAlt")} referrerPolicy="no-referrer" />
          <figcaption>
            <button type="button" className="oml-btn2 oml-sm" disabled={blocked || current === shown} onClick={() => use(shown)} data-ai-image-use="">
              {t(current === shown ? "inUse" : "use")}
            </button>
          </figcaption>
        </figure>
      ) : null}
      {images.length ? (
        <div className="oml-lb" role="group" aria-label={t("library")}>
          <span>{t("library")}</span>
          <ul className="pi-photos">
            {images.map((url, index) => (
              <li key={url}>
                <button type="button" className="pi-photo" aria-pressed={shown === url} aria-label={t("libraryN", { n: index + 1 })} disabled={blocked} onClick={() => setShown(url)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" />
                </button>
              </li>
            ))}
          </ul>
          <span className="oml-hint">{t("libraryHint")}</span>
        </div>
      ) : null}
    </section>
  );
}
