"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withBusiness } from "@/features/businesses/address";
import { connectProfileAction } from "@/features/gbp/identity-actions";

export type FormTexts = {
  titulo: string;
  lede: string;
  nome: string;
  cidade: string;
  cityPlaceholder: string;
  link: string;
  conectar: string;
  lookingUp: string;
  connectedOk: string;
  erroVazio: string;
  erroLink: string;
  erroSaldo: string;
  erroGenerico: string;
  lookupNotice: string;
};

const CODE_ERROR = { vazio: "erroVazio", link: "erroLink", saldo: "erroSaldo" } as const;

export function ProfileFormFields({ initialName, t, embedded = false }: { initialName: string; t: FormTexts; embedded?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [city, setCity] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();

  function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    startSearch(async () => {
      try {
        const r = await connectProfileAction(name, city, link);
        if (!r.ok) {
          setError(t[CODE_ERROR[r.codigo] ?? "erroGenerico"]);
          return;
        }
        setNotice(r.warningCode === "consulta_falhou" ? t.lookupNotice : t.connectedOk);
        router.push(withBusiness("/app/profile", r.profile.id));
      } catch {
        setError(t.erroGenerico);
      }
    });
  }

  return (
    <form onSubmit={send} className={embedded ? "profile-form" : "oml-card profile-form"} aria-describedby={error ? "perfil-erro" : undefined} data-profile="form">
      {embedded ? (
        <p className="oml-s">{t.lede}</p>
      ) : (
        <div className="profile-form-head">
          <h2 className="oml-h2">{t.titulo}</h2>
          <p className="oml-s">{t.lede}</p>
        </div>
      )}
      <label className="oml-lb">
        <span>{t.nome}</span>
        <input className="oml-in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" aria-invalid={Boolean(error)} />
      </label>
      <label className="oml-lb">
        <span>{t.cidade}</span>
        <input className="oml-in" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t.cityPlaceholder} aria-invalid={Boolean(error)} />
      </label>
      <label className="oml-lb">
        <span>{t.link}</span>
        <input className="oml-in" value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="https://maps.google.com/..." aria-invalid={Boolean(error)} />
      </label>
      {error ? (
        <p id="perfil-erro" role="alert" className="oml-notice" data-tone="bad">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="oml-notice">
          {notice}
        </p>
      ) : null}
      <button type="submit" className={embedded ? "oml-btn2 profile-button" : "oml-btn profile-button"} disabled={searching} aria-busy={searching}>
        {searching ? t.lookingUp : t.conectar}
      </button>
    </form>
  );
}
