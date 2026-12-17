import type { ReactNode } from "react";

export default function SiteTemplate({ children }: { children: ReactNode }) {
  return (
    <div className="page" id="content" tabIndex={-1}>
      {children}
    </div>
  );
}
