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

export type GroupId = "email" | "whatsapp";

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
  {
    id: "whatsapp",
    name: "WhatsApp",
    question: "Which WhatsApp number sends the profile alerts?",
    multiple: false,
    providers: [
      {
        id: "evolution",
        name: "Evolution API",
        summary: "Sends the profile alerts (bad review, profile edits, ranking drop, suspension) from a WhatsApp number you connect to your own Evolution API.",
        whereToGet: { text: "Evolution API docs", link: "https://doc.evolution-api.com/v2/en/get-started/introduction" },
        fields: [
          { id: "url", label: "Evolution API address", type: "url", example: "https://evolution.example.com" },
          { id: "instance", storedAs: "instancia", label: "Instance name", example: "openmapseo", hint: "The instance where the sending WhatsApp number is connected (QR code read)." },
          { id: "apiKey", label: "API key", secret: true, hint: "The instance apikey, or the global AUTHENTICATION_API_KEY." },
        ],
      },
    ],
  },
];

export const group = (id: GroupId) => GROUPS.find((g) => g.id === id)!;
export const provider = (g: GroupId, id: string) => group(g).providers.find((p) => p.id === id) ?? null;
