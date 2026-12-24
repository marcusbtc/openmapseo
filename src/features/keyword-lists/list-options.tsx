"use client";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import Link from "@/ui/app/link";

import type { ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListOptions({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, businessId, profiles, t, canWrite } = setup;
  const { pending, name, setName, profileId, setProfileId, view, saveDetails, deleteList } = editor;
  const id = encodeURIComponent(list.id);
  const csv = new URLSearchParams({ groups: view === "ai" ? "ai" : "free", ...(businessId ? { [BUSINESS_PARAM]: businessId } : {}) });

  return (
    <section className="oml-card" aria-label={t.options}>
      {canWrite ? (
        <form
          className="kl-fields"
          onSubmit={(event) => {
            event.preventDefault();
            saveDetails();
          }}
        >
          <label className="oml-lb">
            {t.name}
            <input className="oml-in" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required disabled={pending} />
          </label>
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
          <button type="submit" className="oml-btn2 kl-save" disabled={pending}>
            {t.saveDetails}
          </button>
        </form>
      ) : null}
      <div className="oml-row">
        <Link className="oml-btn2 oml-sm" href={`/app/grid?list=${id}`} data-keyword-list-grid="">
          {t.useGrid}
        </Link>
        <Link className="oml-btn2 oml-sm" href={`/app/grid/scheduled/new?list=${id}`} data-keyword-list-campaign="">
          {t.useCampaign}
        </Link>
        <a className="oml-btn2 oml-sm" href={`/app/keyword-lists/${id}/csv?${csv}`} data-keyword-list-csv="">
          {t.exportCsv}
        </a>
        {canWrite ? (
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={deleteList} data-keyword-list-delete="">
            {t.deleteList}
          </button>
        ) : null}
      </div>
    </section>
  );
}
