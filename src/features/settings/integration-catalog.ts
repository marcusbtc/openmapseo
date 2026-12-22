import { DEFAULT_TEXT_MODEL, type TextAi } from "@/platform/ai/text";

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

export type GroupId = "email" | "ai";

const aiFields = (id: TextAi, keyExample: string): Field[] => [
  { id: "apiKey", label: "API key", secret: true, example: keyExample },
  { id: "model", label: "Model", optional: true, example: DEFAULT_TEXT_MODEL[id], hint: "Leave it empty to use the model shown in the field" },
];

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
    id: "ai",
    name: "AI",
    question: "Which AI writes for you?",
    multiple: true,
    providers: [
      {
        id: "anthropic",
        name: "Claude",
        summary: "Anthropic models.",
        whereToGet: { text: "Claude Console → API keys", link: "https://platform.claude.com/settings/keys" },
        fields: aiFields("anthropic", "sk-ant-…"),
      },
      {
        id: "openai",
        name: "OpenAI",
        summary: "GPT models.",
        whereToGet: { text: "OpenAI Platform → API keys", link: "https://platform.openai.com/api-keys" },
        fields: aiFields("openai", "sk-…"),
      },
      {
        id: "gemini",
        name: "Gemini",
        summary: "Google models. The same key also makes the images of the posts.",
        whereToGet: { text: "Google AI Studio → API keys", link: "https://aistudio.google.com/apikey" },
        fields: aiFields("gemini", "AIza…"),
      },
    ],
  },
];

export const group = (id: GroupId) => GROUPS.find((g) => g.id === id)!;
export const provider = (g: GroupId, id: string) => group(g).providers.find((p) => p.id === id) ?? null;
