export function questionsAddress(subject: string, country: string): string {
  return `/app/questions?${new URLSearchParams({ q: subject, c: country })}`;
}
