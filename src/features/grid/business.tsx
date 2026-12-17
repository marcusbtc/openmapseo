import { PrimaryPicker } from "@/features/businesses/main-business";
import type { BusinessesResult } from "@/features/businesses/actions";

export type BusinessOption = { id: string; name: string; city: string | null };

export function GridBusiness({
  options,
  current,
  canEdit,
  withGoogle,
  label,
  swap,
}: {
  options: readonly BusinessOption[];
  current: string;
  canEdit: boolean;
  withGoogle: boolean;
  label: string;
  swap: (profileId: string) => Promise<BusinessesResult>;
}) {
  if (options.length > 1) {
    return (
      <div className="gr-business" data-grid="business">
        <PrimaryPicker options={options.map((o) => ({ id: o.id, nome: o.name, cidade: o.city }))} atual={current} swap={swap} podeEditar={canEdit} comGoogle={withGoogle} />
      </div>
    );
  }
  const only = options.find((o) => o.id === current) ?? options[0];
  if (!only) return null;
  return (
    <p className="gr-business gr-business-one" data-grid="business">
      <span className="gr-business-label">{label}</span>
      <span className="gr-business-name">{only.city ? `${only.name} · ${only.city}` : only.name}</span>
    </p>
  );
}
