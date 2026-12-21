import type { ReactNode } from "react";

export default function SiteTemplate({ children }: { children: ReactNode }) {
  return (
    <main className="page" id="content" tabIndex={-1}>
      {children}
    </main>
  );
}
