export const revalidated: string[] = [];
export const refreshed = { times: 0 };

export function revalidatePath(path: string): void {
  revalidated.push(path);
}

export function revalidateTag(): void {}

export function refresh(): void {
  refreshed.times += 1;
}
