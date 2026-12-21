export type Field = {
  id: string;
  label: string;
  secret?: boolean;
  type?: "url" | "email";
  hint?: string;
  example?: string;
  optional?: boolean;
  storedAs?: string;
};

export type Provider = {
  id: string;
  name: string;
  summary: string;
  whereToGet?: { text: string; link: string };
  fields: Field[];
  service?: string;
};

export type Group = {
  id: GroupId;
  name: string;
  question: string;
  multiple: boolean;
  providers: Provider[];
};

export type GroupId = "email";

export const GROUPS: Group[] = [
  {
    id: "email",
    name: "Email",
    question: "Which service sends the password reset email?",
    multiple: false,
    providers: [
      {
        id: "resend",
        name: "Resend",
        summary: "Sends password reset links, team invitations, profile alerts and client reports.",
        whereToGet: { text: "Resend → API Keys", link: "https://resend.com/api-keys" },
        fields: [
          { id: "apiKey", label: "API key", secret: true, example: "re_…" },
          { id: "sender", storedAs: "remetente", label: "From", type: "email", example: "Open Map SEO <alerts@yourdomain.com>", hint: "A domain verified in Resend. To test: onboarding@resend.dev" },
        ],
      },
    ],
  },
];

export const group = (id: GroupId) => GROUPS.find((g) => g.id === id)!;
export const provider = (g: GroupId, id: string) => group(g).providers.find((p) => p.id === id) ?? null;
