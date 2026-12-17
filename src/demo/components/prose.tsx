import ReactMarkdown, { type Components } from "react-markdown";

import { ProtectedEmail } from "@/features/site/protected-email";

const MAILTO = "mailto:";

const COMPONENTS: Components = {
  a: ({ href, children }) => (href?.startsWith(MAILTO) ? <ProtectedEmail address={href.slice(MAILTO.length)} /> : <a href={href}>{children}</a>),
};

export function Prose({ texto }: { texto: string }) {
  return (
    <div className="prose">
      <ReactMarkdown components={COMPONENTS}>{texto}</ReactMarkdown>
    </div>
  );
}
