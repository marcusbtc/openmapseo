function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((word) => [...word][0]) : [...(words[0] ?? "")].slice(0, 2);
  return letters.join("").toUpperCase();
}

export function Monogram({ name }: { name: string }) {
  return (
    <span className="cit-monogram" aria-hidden="true">
      {initials(name)}
    </span>
  );
}
