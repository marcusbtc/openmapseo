import type { Locale } from "@/platform/i18n/locale";

export function Flag({ locale }: { locale: Locale }) {
  if (locale === "pt-BR") {
    return (
      <svg className="flag" width="20" height="14" viewBox="0 0 20 14" aria-hidden="true">
        <rect width="20" height="14" fill="#009C3B" />
        <path d="M10 2l7 5-7 5-7-5z" fill="#FFDF00" />
        <circle cx="10" cy="7" r="2.6" fill="#002776" />
      </svg>
    );
  }
  if (locale === "es") {
    return (
      <svg className="flag" width="20" height="14" viewBox="0 0 20 14" aria-hidden="true">
        <rect width="20" height="14" fill="#AA151B" />
        <rect y="3.5" width="20" height="7" fill="#F1BF00" />
      </svg>
    );
  }
  return (
    <svg className="flag" width="20" height="14" viewBox="0 0 20 14" aria-hidden="true">
      <rect width="20" height="14" fill="#FEFFFA" />
      {[0, 2, 4, 6, 8, 10, 12].map((y) => (
        <rect key={y} y={y} width="20" height="1" fill="#B22234" />
      ))}
      <rect width="9" height="7.5" fill="#3C3B6E" />
    </svg>
  );
}
