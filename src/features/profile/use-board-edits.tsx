"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { DescriptionWriter } from "@/features/description-writer/writer";
import type { IdItem } from "@/features/health/health";
import { ContactFields } from "@/features/profile-edit/contact-fields";
import { EditWindow } from "@/features/profile-edit/edit-window";
import { useLocationEdit } from "@/features/profile-edit/use-location-edit";
import { useProfileEdit } from "@/features/profile-edit/use-profile-edit";

import type { EditableItem, Edits } from "./panel";
import { useListingEdit } from "./use-listing-edit";

type Writer = { kind: "closed" | "open" } | { kind: "saved"; text: string };

export type BoardEdits = ReturnType<typeof useBoardEdits>;

export function useBoardEdits(business: { id: string; name: string }, edits: Edits | null) {
  const t = useTranslations("app.profileEdit");
  const contact = useProfileEdit(business.id);
  const location = useLocationEdit(business.id, business.name);
  const listing = useListingEdit(edits?.listing ?? null, business.id);
  const [writer, setWriter] = useState<Writer>({ kind: "closed" });
  const [asked, setAsked] = useState<EditableItem | null>(null);

  const open = (item: EditableItem) => {
    setAsked(item);
    setWriter({ kind: "closed" });
    if (item === "telefone" || item === "site") contact.open();
    else if (item === "endereco") location.openAddress();
    else if (item === "atributos") location.openAttributes();
    else listing.open(item);
  };

  const { phase } = contact;
  const contactNotice = phase.kind === "idle" && phase.notice ? { text: phase.notice, tone: phase.tone } : null;
  const sent = listing.notice ?? (writer.kind === "saved" ? writer.text : null);
  const writerPrice = edits?.writerPrice ?? null;

  return {
    can: (item: IdItem): item is EditableItem => edits?.items.some((own) => own === item) ?? false,
    open,
    write: writerPrice === null ? null : () => setWriter({ kind: "open" }),
    busy: contact.pending || location.pending ? asked : null,
    notice: contactNotice ?? location.notice ?? (sent ? { text: sent, tone: "ok" as const } : null),
    windows: (
      <>
        <EditWindow edit={contact} title={t("formTitle")} businessName={business.name}>
          {(props) => <ContactFields {...props} />}
        </EditWindow>
        {location.dialog}
        {listing.dialog}
        {writerPrice === null ? null : (
          <DescriptionWriter profileId={business.id} businessName={business.name} price={writerPrice} open={writer.kind === "open"} close={() => setWriter({ kind: "closed" })} saved={(text) => setWriter({ kind: "saved", text })} />
        )}
      </>
    ),
  };
}
