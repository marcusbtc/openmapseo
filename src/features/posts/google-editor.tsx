"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { uploadGooglePostPhoto, prepareGooglePost, publishGooglePost } from "@/features/posts/google-actions";
import type { PostView } from "@/features/engines/analyses";
import { TEXT_MAX, CTA_KINDS, type GooglePost, type Draft, type CtaKind } from "@/platform/google-business/local-posts";

import { PostCard, type CardTexts } from "./post-card";
import { PostImage } from "./post-image";

export type EditorTexts = Record<string, string> & {
  ctas: Record<CtaKind, string>;
  states: Record<string, string>;
  errors: Record<string, string>;
};

type Fields = { texto: string; cta: CtaKind | "none"; ctaUrl: string; imagem: string };
type Phase =
  | { tipo: "lista"; aviso?: { ok: boolean; texto: string } }
  | { tipo: "editando"; alvo: string; campos: Fields; erro?: string }
  | { tipo: "previa"; alvo: string; campos: Fields; rascunho: Draft; assinatura: string; erro?: string };

const EMPTY: Fields = { texto: "", cta: "none", ctaUrl: "", imagem: "" };
const hostDe = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};
const fieldsOf = (p: GooglePost): Fields => ({ texto: p.texto, cta: p.cta ?? "none", ctaUrl: p.ctaUrl ?? "", imagem: p.imagem ?? "" });

export function EditorGoogle({ local, postagens, texts, cartao, idioma }: { local: string; postagens: GooglePost[]; texts: EditorTexts; cartao: CardTexts; idioma: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ tipo: "lista" });
  const [pending, begin] = useTransition();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const data = (iso: string | null) => (iso ? new Intl.DateTimeFormat(idioma, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso)) : null);
  const errorOf = (code: string) => texts.errors[code] ?? texts.errors.indisponivel;
  const vista = (r: Draft, createdAt: string | null, link: string | null): PostView => ({
    data: createdAt ? createdAt.slice(0, 10) : null,
    texto: r.texto,
    cta: r.cta ? texts.ctas[r.cta] : "none",
    ctaUrl: r.ctaUrl,
    imagem: r.imagem,
    link,
  });

  const viewPreview = (target: string, fields: Fields) =>
    begin(async () => {
      const r = await prepareGooglePost(target, fields).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ tipo: "editando", alvo: target, campos: fields, erro: errorOf(r.erro) });
      setPhase({ tipo: "previa", alvo: target, campos: fields, rascunho: r.rascunho, assinatura: r.assinatura });
    });

  const publish = (f: Extract<Phase, { tipo: "previa" }>) =>
    begin(async () => {
      const r = await publishGooglePost(f.alvo, f.rascunho, f.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, erro: errorOf(r.erro) });
      setPhase({ tipo: "lista", aviso: { ok: true, texto: texts.published } });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ tipo: "lista" });
  };
  let window: ReactNode = null;
  let windowTitle = "";

  if (phase.tipo === "editando") {
    const c = phase.campos;
    const changes = (p: Partial<Fields>) => setPhase({ ...phase, campos: { ...c, ...p }, erro: undefined });
    windowTitle = "postagem-editar-titulo";
    window = (
      <form
        className="cx-post-board cx-post-editor"
        data-editor-post={phase.alvo === "novo" ? "new" : "edit"}
        onSubmit={(e) => {
          e.preventDefault();
          viewPreview(phase.alvo, c);
        }}
      >
        <h3 id="postagem-editar-titulo" className="oml-h2">{phase.alvo === "novo" ? texts.new : texts.editTitle}</h3>
        <label className="oml-lb">
          <span>{texts.text}</span>
          <textarea className="oml-in" required rows={5} maxLength={TEXT_MAX} value={c.texto} onChange={(e) => changes({ texto: e.target.value })} />
          <span className="cx-post-count" aria-live="polite">
            {texts.count.replace("{n}", String([...c.texto].length))}
          </span>
        </label>
        <div className="cx-post-editor-row">
          <label className="oml-lb">
            <span>{texts.cta}</span>
            <select className="oml-in" value={c.cta} onChange={(e) => changes({ cta: e.target.value as Fields["cta"] })}>
              <option value="none">{texts.ctaNone}</option>
              {CTA_KINDS.map((t) => (
                <option key={t} value={t}>
                  {texts.ctas[t]}
                </option>
              ))}
            </select>
          </label>
          {c.cta !== "none" && c.cta !== "CALL" ? (
            <label className="oml-lb">
              <span>{texts.ctaUrl}</span>
              <input className="oml-in" type="url" required inputMode="url" placeholder="https://" maxLength={2000} value={c.ctaUrl} onChange={(e) => changes({ ctaUrl: e.target.value })} />
            </label>
          ) : null}
        </div>
        <ImageField valor={c.imagem} changes={(image) => changes({ imagem: image })} texts={texts} busy={setUploadingPhoto} />
        {phase.erro ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {phase.erro}
          </p>
        ) : null}
        <div className="cx-engine-buttons cx-post-editor-actions">
          <button type="submit" className="oml-btn" disabled={pending || uploadingPhoto} aria-busy={pending} data-post-preview="">
            {texts.preview}
          </button>
          <button type="button" className="oml-btn2" disabled={pending} onClick={close}>
            {texts.cancel}
          </button>
        </div>
      </form>
    );
  }

  if (phase.tipo === "previa") {
    const original = phase.alvo === "novo" ? null : postagens.find((p) => p.name === phase.alvo);
    const r = phase.rascunho;
    const summary: Array<[string, string]> = [
      [texts.sumText, texts.chars.replace("{n}", String([...r.texto].length))],
      [texts.sumButton, r.cta ? [texts.ctas[r.cta], r.ctaUrl ? hostDe(r.ctaUrl) : null].filter(Boolean).join(" · ") : texts.sumNone],
      [texts.sumImage, r.imagem ? texts.sumWithImage : texts.sumNoImage],
    ];
    windowTitle = "postagem-confirmar-titulo";
    window = (
      <section className="cx-post-board cx-post-preview" data-preview-post="" aria-describedby="postagem-confirmar-texto">
        <div className="cx-post-preview-stage">
          <p className="cx-post-preview-label">{texts.previewTitle}</p>
          <PostCard p={vista(r, original?.criadaEm ?? null, original?.link ?? null)} data={data(original?.criadaEm ?? null)} texts={cartao} />
        </div>
        <div className="cx-post-preview-side">
          <h3 id="postagem-confirmar-titulo" className="oml-h2">{texts.confirmTitle}</h3>
          <p id="postagem-confirmar-texto" className="cx-post-hint">
            {texts.confirmText}
          </p>
          <dl className="cx-post-summary">
            {summary.map(([dt, dd]) => (
              <div key={dt}>
                <dt>{dt}</dt>
                <dd>{dd}</dd>
              </div>
            ))}
          </dl>
          {phase.erro ? (
            <p className="oml-notice" data-tone="bad" role="alert">
              {phase.erro}
            </p>
          ) : null}
          <div className="cx-engine-buttons">
            <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => publish(phase)} data-post-publish="">
              {pending ? texts.sending : texts.publish}
            </button>
            <button type="button" className="oml-btn2" disabled={pending} onClick={() => setPhase({ tipo: "editando", alvo: phase.alvo, campos: phase.campos })}>
              {texts.back}
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="cx-post-manage" data-editor-google="connected">
      {window ? (
        <Window titulo={windowTitle} close={close}>
          {window}
        </Window>
      ) : null}
      <div className="cx-post-manage-header">
        <p className="cx-post-hint">{texts.profile.replace("{local}", local)}</p>
        <button type="button" className="oml-btn2" onClick={() => setPhase({ tipo: "editando", alvo: "novo", campos: EMPTY })} data-post-new="">
          {texts.new}
        </button>
      </div>
      {phase.tipo === "lista" && phase.aviso ? (
        <p className="oml-notice" data-tone={phase.aviso.ok ? "ok" : "bad"} role="status">
          {phase.aviso.texto}
        </p>
      ) : null}
      {postagens.length ? (
        <ul className="oml-tile oml-flush cx-post-rows">
          {postagens.map((p) => (
            <PostRow
              key={p.name}
              p={p}
              data={data(p.criadaEm)}
              texts={texts}
              cartao={cartao}
              editar={() => setPhase({ tipo: "editando", alvo: p.name, campos: fieldsOf(p) })}
            />
          ))}
        </ul>
      ) : (
        <p className="cx-post-hint">{texts.empty}</p>
      )}
    </div>
  );
}

function Window({ titulo, close: closePanel, children }: { titulo: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="oml-dialog cx-post-window"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        closePanel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePanel();
      }}
    >
      {children}
    </dialog>
  );
}

const validHttps = (u: string) => {
  try {
    return new URL(u.trim()).protocol === "https:";
  } catch {
    return false;
  }
};

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_ORIGINAL_MAX = 20 * 1024 * 1024;
const PHOTO_SIDE = 2048;

async function shrinkPhoto(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f).catch(() => {
    throw new Error("foto_falhou");
  });
  if (bmp.width < 250 || bmp.height < 250) throw new Error("foto_pequena");
  const k = Math.min(1, PHOTO_SIDE / Math.max(bmp.width, bmp.height));
  const screen = document.createElement("canvas");
  screen.width = Math.round(bmp.width * k);
  screen.height = Math.round(bmp.height * k);
  const ctx = screen.getContext("2d");
  if (!ctx) throw new Error("foto_falhou");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, screen.width, screen.height);
  ctx.drawImage(bmp, 0, 0, screen.width, screen.height);
  return new Promise((ok, failure) => screen.toBlob((b) => (b ? ok(b) : failure(new Error("foto_falhou"))), "image/jpeg", 0.88));
}

function ImageField({ valor, changes, texts, busy }: { valor: string; changes: (v: string) => void; texts: EditorTexts; busy: (v: boolean) => void }) {
  const [vista, setVista] = useState(valor.trim());
  const [local, setLocal] = useState<string | null>(null);
  const [state, setState] = useState<{ tipo: "parado" } | { tipo: "enviando" } | { tipo: "erro"; codigo: string }>({ tipo: "parado" });
  const [about, setAbout] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setVista(valor.trim()), 400);
    return () => clearTimeout(t);
  }, [valor]);
  useEffect(() => {
    if (local && state.tipo !== "enviando" && vista === valor.trim() && vista) {
      const t = setTimeout(() => {
        URL.revokeObjectURL(local);
        setLocal(null);
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [local, state, vista, valor]);

  const send = async (f: File | undefined) => {
    if (!f) return;
    const error = (code: string) => {
      setLocal((before) => {
        if (before) URL.revokeObjectURL(before);
        return null;
      });
      setState({ tipo: "erro", codigo: code });
      busy(false);
    };
    if (!PHOTO_TYPES.includes(f.type)) return error("foto_tipo");
    if (f.size > PHOTO_ORIGINAL_MAX) return error("foto_tamanho");
    if (local) URL.revokeObjectURL(local);
    setLocal(URL.createObjectURL(f));
    setState({ tipo: "enviando" });
    busy(true);
    try {
      const form = new FormData();
      form.set("foto", new File([await shrinkPhoto(f)], "foto.jpg", { type: "image/jpeg" }));
      const r = await uploadGooglePostPhoto(form);
      if (!r.ok) return error(r.erro);
      changes(r.url);
      setState({ tipo: "parado" });
      busy(false);
    } catch (e) {
      error(e instanceof Error && e.message.startsWith("foto_") ? e.message : "foto_falhou");
    }
  };

  const ok = validHttps(vista);
  const notice = !vista ? texts.sumNoImage : ok ? texts.imageFailed : texts.errors.imagem_url;
  const status = state.tipo === "enviando" ? "enviando" : state.tipo === "erro" ? "erro" : local ? "arquivo" : !vista ? "vazia" : ok ? "link" : "invalida";
  return (
    <div
      className={`cx-post-editor-image${about ? " cx-post-editor-image--about" : ""}`}
      data-editor-image={status}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setAbout(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbout(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setAbout(false);
        void send(e.dataTransfer.files[0]);
      }}
    >
      <div className="cx-post-editor-mini" aria-live="polite">
        {local ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cx-post-img" src={local} alt={texts.imageThumbAlt} />
        ) : (
          <PostImage key={ok ? vista : `x-${vista ? 1 : 0}`} src={ok ? vista : null} alt={texts.imageThumbAlt} aviso={notice} />
        )}
        {state.tipo === "enviando" ? (
          <span className="cx-post-editor-mini-state" role="status">
            {texts.uploading}
          </span>
        ) : null}
      </div>
      <div className="cx-post-editor-image-fields">
        <span className="oml-lb">{texts.imageSection}</span>
        <div className="cx-post-editor-image-actions">
          <button type="button" className="oml-btn2 oml-sm cx-post-choose" disabled={state.tipo === "enviando"} onClick={() => file.current?.click()} data-post-choose="">
            {valor ? texts.replaceImage : texts.chooseImage}
          </button>
          <span className="cx-post-hint">{texts.dropHint}</span>
          {valor && state.tipo !== "enviando" ? (
            <button
              type="button"
              className="cx-link cx-post-remove"
              onClick={() => {
                changes("");
                setState({ tipo: "parado" });
              }}
            >
              {texts.removeImage}
            </button>
          ) : null}
          <input
            ref={file}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            hidden
            data-post-file=""
            onChange={(e) => {
              void send(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        {state.tipo === "erro" ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {texts.errors[state.codigo] ?? texts.errors.foto_falhou}
          </p>
        ) : null}
        <label className="oml-lb">
          <span className="cx-post-hint">{texts.image}</span>
          <input
            className="oml-in"
            type="url"
            inputMode="url"
            placeholder="https://"
            maxLength={2000}
            value={valor}
            onChange={(e) => {
              setState({ tipo: "parado" });
              changes(e.target.value);
            }}
          />
        </label>
        <span className="cx-post-hint">{texts.imageHint}</span>
      </div>
    </div>
  );
}

function PostRow({ p, data, texts, cartao, editar }: { p: GooglePost; data: string | null; texts: EditorTexts; cartao: CardTexts; editar: () => void }) {
  const cta = p.cta ? texts.ctas[p.cta] : null;
  return (
    <li className="cx-post-row" data-post-item="">
      <div className="cx-post-row-mini">
        <PostImage src={p.imagem} alt={cartao.imageAlt.replace("{date}", data ?? "")} aviso={p.imagem ? cartao.imageBroken : cartao.noImage} />
      </div>
      <div className="cx-post-row-body">
        <p className="cx-post-row-meta">
          {p.criadaEm && data ? <time dateTime={p.criadaEm.slice(0, 10)}>{data}</time> : null}
          {p.estado && p.estado !== "LIVE" ? <span className="cx-post-state">{texts.states[p.estado] ?? p.estado}</span> : null}
        </p>
        <p className="cx-post-row-text">{p.texto}</p>
        {cta ? (
          p.ctaUrl ? (
            <a className="cx-post-cta" href={p.ctaUrl} target="_blank" rel="noopener noreferrer nofollow">
              {cta}
            </a>
          ) : (
            <span className="cx-post-cta">{cta}</span>
          )
        ) : null}
      </div>
      <div className="cx-post-row-actions">
        {p.link ? (
          <a className="cx-link cx-post-link" href={p.link} target="_blank" rel="noopener noreferrer nofollow">
            {cartao.open}
          </a>
        ) : null}
        {p.editavel ? (
          <button type="button" className="oml-btn2 oml-sm cx-post-edit" onClick={editar} data-post-edit="">
            {texts.edit}
          </button>
        ) : (
          <span className="cx-post-hint">{texts.notEditable}</span>
        )}
      </div>
    </li>
  );
}
