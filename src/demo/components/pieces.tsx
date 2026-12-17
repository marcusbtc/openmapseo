import type { ReactNode } from "react";

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="eyebrow">
      <span className="eyebrow-dot" aria-hidden="true" />
      {children}
    </p>
  );
}

export function Check({ open: aberto = false }: { open?: boolean }) {
  return (
    <svg className={aberto ? "ok ok-open" : "ok"} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill={aberto ? "none" : "currentColor"} stroke="currentColor" strokeWidth="1.6" />
      {aberto ? null : <path d="M5.6 10.2 8.5 13.1 14.4 7" fill="none" stroke="var(--color-ghost)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function Sample({ rotulo, command, bloco, nota }: { rotulo: string; command: string; bloco: string; nota: string }) {
  return (
    <figure className="example">
      <figcaption>{rotulo}</figcaption>
      <pre>
        <code>
          <span className="example-prompt">{`› ${command}`}</span>
          {`\n${bloco}`}
        </code>
      </pre>
      <p>{nota}</p>
    </figure>
  );
}
