import type { ReactNode } from "react";

export function PageHeader({ title, lede, children, className, actionsClassName }: { title: ReactNode; lede?: ReactNode; children?: ReactNode; className?: string; actionsClassName?: string }) {
  return (
    <header className={className ? `oml-head ${className}` : "oml-head"}>
      <div className="oml-head-text">
        <h1 className="oml-h1">{title}</h1>
        {lede ? <p className="oml-p">{lede}</p> : null}
      </div>
      {children ? <div className={actionsClassName ? `oml-head-actions ${actionsClassName}` : "oml-head-actions"}>{children}</div> : null}
    </header>
  );
}
