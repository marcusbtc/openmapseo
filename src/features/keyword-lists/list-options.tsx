"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { AppIcon } from "@/ui/app/icons";
import Link from "@/ui/app/link";

import type { ListSetup } from "./list-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListOptions({ setup, editor }: { setup: ListSetup; editor: ListEditorState }) {
  const t = useTranslations("app.keywordLists");
  const { list, businessId, profiles, canWrite, canSchedule, volumeCredits, aiCredits } = setup;
  const { pending, save, readVolume, groupWithAi, deleteList } = editor;
  const [name, setName] = useState(list.name);
  const [profileId, setProfileId] = useState(list.profileId ?? "");
  const id = encodeURIComponent(list.id);
  const csv = new URLSearchParams({ groups: list.topicsByAi ? "ai" : "free", ...(businessId ? { [BUSINESS_PARAM]: businessId } : {}) });
  const words = list.items.length;

  return (
    <section className="oml-card" aria-label={t("options")}>
      {canWrite ? (
        <form
          className="kl-fields"
          onSubmit={(event) => {
            event.preventDefault();
            save(name, profileId || null);
          }}
        >
          <label className="oml-lb">
            {t("name")}
            <input className="oml-in" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={pending} />
          </label>
          <label className="oml-lb">
            {t("profile")}
            <select className="oml-in" value={profileId} onChange={(event) => setProfileId(event.target.value)} disabled={pending}>
              <option value="">{t("profileNone")}</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="oml-btn2 kl-save" disabled={pending}>
            {t("saveDetails")}
          </button>
        </form>
      ) : null}
      <div className="oml-row">
        {canSchedule && words > 0 ? (
          <Link className="oml-btn2 oml-sm" href={`/app/grid/scheduled/new?list=${id}`} data-keyword-list-campaign="">
            {t("useCampaign")}
          </Link>
        ) : null}
        <a className="oml-btn2 oml-sm" href={`/app/keyword-lists/${id}/csv?${csv}`} data-keyword-list-csv="">
          {t("exportCsv")}
        </a>
        {canWrite && volumeCredits !== null && words > 0 ? (
          <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={readVolume}>
            {t("updateVolume", { n: volumeCredits })}
          </button>
        ) : null}
        {canWrite && aiCredits !== null && !list.topicsByAi && words > 1 ? (
          <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={groupWithAi} data-keyword-list-ai="">
            <AppIcon name="sparkles" size={16} />
            {t("groupAi", { n: aiCredits })}
          </button>
        ) : null}
        {canWrite ? (
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={deleteList} data-keyword-list-delete="">
            {t("deleteList")}
          </button>
        ) : null}
      </div>
    </section>
  );
}
