export function reviewAnchor(id: string): string {
  return `review-${id.slice(id.lastIndexOf("/") + 1).replace(/[^\w-]/g, "")}`;
}
