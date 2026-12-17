import type { ReactNode } from "react";

export function Figure({
  titulo,
  legenda,
  window: timeWindow,
  active,
  about,
  children,
}: {
  titulo: string;
  legenda: string;
  window: string;
  active: number;
  about?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="home-figure">
      <div className="mini-stage" aria-hidden="true">
        <div className="mini-window">
          <div className="mini-bar">
            <i />
            <i />
            <i />
            <span>{timeWindow}</span>
          </div>
          <div className="mini-inner">
            <div className="mini-side">
              {[0, 1, 2, 3, 4, 5].map((item) => (
                <span key={item} data-active={item === active ? "true" : "false"}>
                  <i />
                  <i />
                </span>
              ))}
            </div>
            <div className="mini-content">{children}</div>
          </div>
        </div>
        {about}
      </div>
      <figcaption>
        <span>{titulo}</span>
        <span>{legenda}</span>
      </figcaption>
    </figure>
  );
}
