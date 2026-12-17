import { LOGO_DOT_COLOR, LOGO_PIN } from "@/ui/app/logo";

export function PinBrand({ id, tamanho = 28, cor = "currentColor" }: { id: string; tamanho?: number; cor?: string }) {
  const mascara = `oml-site-${id}`;
  return (
    <svg width={tamanho} height={tamanho} viewBox="4 3 40 40" aria-hidden="true">
      <defs>
        <mask id={mascara} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <rect width="48" height="48" fill="#fff" />
          <circle cx="23" cy="18" r="7.7" fill="#000" />
          <path d="M27.8 22.8l5.2 5.2" stroke="#000" strokeWidth="3.2" strokeLinecap="round" />
        </mask>
      </defs>
      <path d={LOGO_PIN} fill={cor} mask={`url(#${mascara})`} />
      <circle cx="23" cy="18" r="5.1" fill={LOGO_DOT_COLOR} />
    </svg>
  );
}
