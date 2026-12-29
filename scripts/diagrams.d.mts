export type Model = { name: string; table: string; owners: string[]; aboutOneBusiness: boolean };

export function readModels(schema: string): Model[];
export function dataDiagram(models: readonly Model[]): string;
export function readSubjects(root: string): Array<{ file: string; title: string; models: Model[] }>;
export function everyModel(root: string): Model[];
export function renderData(root: string): string;
export function section(page: string, title: string): string;
export function mermaidOf(text: string): string[];
