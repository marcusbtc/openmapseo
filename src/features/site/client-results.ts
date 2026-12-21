export type ClientResult = {
  id: "gynecology" | "clinic" | "sandwich";
  before: number;
  after: number;
  months: number;
};

export const CLIENT_RESULTS: readonly ClientResult[] = [
  { id: "gynecology", before: 37, after: 984, months: 5 },
  { id: "sandwich", before: 100, after: 1024, months: 4 },
  { id: "clinic", before: 30, after: 380, months: 3 },
];

export function beforeShare({ before, after }: ClientResult): string {
  return `${((before / after) * 100).toFixed(1)}%`;
}
