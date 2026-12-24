"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withBusiness } from "@/features/businesses/address";

import { createKeywordListAction, type ListAnswer } from "./actions";

export function CreateListForm({
  profiles,
  initialProfile,
  t,
  primary,
}: {
  profiles: ReadonlyArray<{ id: string; label: string }>;
  initialProfile: string | null;
  t: { name: string; namePlaceholder: string; profile: string; profileNone: string; create: string; creating: string; errors: Readonly<Record<string, string>> };
  primary: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [profileId, setProfileId] = useState(initialProfile ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="oml-col"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          const answer = await createKeywordListAction({ name, profileId: profileId || null }).catch((): ListAnswer => ({ ok: false, code: "failed" }));
          if (!answer.ok) {
            setError(t.errors[answer.code] ?? t.errors.failed ?? "");
            return;
          }
          setName("");
          router.push(withBusiness(`/app/keyword-lists?list=${encodeURIComponent(answer.id)}`, profileId || initialProfile));
          router.refresh();
        });
      }}
      data-keyword-list-create=""
    >
      <label className="oml-lb">
        {t.name}
        <input className="oml-in" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} maxLength={80} required disabled={pending} />
      </label>
      {profiles.length > 1 ? (
        <label className="oml-lb">
          {t.profile}
          <select className="oml-in" value={profileId} onChange={(e) => setProfileId(e.target.value)} disabled={pending}>
            <option value="">{t.profileNone}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="oml-row">
        <button type="submit" className={primary ? "oml-btn" : "oml-btn2"} disabled={pending || !name.trim()}>
          {pending ? t.creating : t.create}
        </button>
      </div>
      {error ? (
        <p className="oml-notice oml-inline" data-tone="bad" role="status">
          {error}
        </p>
      ) : null}
    </form>
  );
}
