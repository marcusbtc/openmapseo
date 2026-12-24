"use client";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import Link from "@/ui/app/link";

import { updateKeywordListAction } from "./actions";
import type { ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListDetails({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, businessId, profiles, t, canWrite } = setup;
  const { pending, name, setName, profileId, setProfileId, view, status, run, deleteList } = editor;

  const csv = new URLSearchParams({ groups: view, ...(businessId ? { [BUSINESS_PARAM]: businessId } : {}) });

  return (
    <section className="oml-card oml-col" aria-labelledby="kl-name">
      <div className="oml-row oml-sp">
        <h2 id="kl-name" className="oml-h2">
          {list.name}
        </h2>
        <div className="oml-row kl-use">
          <Link className="oml-btn3 oml-sm" href={`/app/grid?list=${encodeURIComponent(list.id)}`} data-keyword-list-grid="">
            {t.useGrid}
          </Link>
          <Link className="oml-btn3 oml-sm" href={`/app/grid/scheduled/new?list=${encodeURIComponent(list.id)}`} data-keyword-list-campaign="">
            {t.useCampaign}
          </Link>
          <a className="oml-btn3 oml-sm" href={`/app/keyword-lists/${encodeURIComponent(list.id)}/csv?${csv}`} data-keyword-list-csv="">
            {t.exportCsv}
          </a>
        </div>
      </div>
      {canWrite ? (
        <form
          className="kl-fields"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateKeywordListAction(list.id, { name, profileId: profileId || null }), () => t.saved);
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
          <div className="oml-row kl-actions">
            <button type="submit" className="oml-btn2 oml-sm" disabled={pending}>
              {t.saveDetails}
            </button>
            <button
              type="button"
              className="oml-btn3 oml-sm"
              disabled={pending}
              onClick={deleteList}
              data-keyword-list-delete=""
            >
              {t.deleteList}
            </button>
          </div>
        </form>
      ) : null}
      {status ? (
        <p className="oml-notice oml-inline" data-tone={status.tone} role="status">
          {status.text}
        </p>
      ) : null}
    </section>
  );
}
