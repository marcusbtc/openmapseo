export const SERVICE_IDS = ["google", "data", "ai", "email"] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];
export type ServerServiceId = Extract<ServiceId, "google" | "data">;

export const HOSTED_NAME = "openmapseo.com";
export const HOSTED_DIALOG = "set-hosted";

export type Service = { id: ServiceId; on: boolean; hosted: boolean; detail: string | null };

export type ServiceState = {
  google: boolean;
  data: "own" | "hosted" | null;
  ai: { name: string; model: string } | "hosted" | null;
  email: boolean;
};

export const SERVER_VARIABLES: Record<ServerServiceId, readonly string[]> = {
  google: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  data: ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"],
};

export function isServerService(id: ServiceId): id is ServerServiceId {
  return id in SERVER_VARIABLES;
}

const DATA_DETAIL = { own: "DataForSEO", hosted: HOSTED_NAME } as const;

function aiDetail(ai: ServiceState["ai"]): string | null {
  if (!ai) return null;
  return ai === "hosted" ? HOSTED_NAME : `${ai.name} · ${ai.model}`;
}

export function listServices({ google, data, ai, email }: ServiceState): Service[] {
  return [
    { id: "google", on: google, hosted: false, detail: null },
    { id: "data", on: data !== null, hosted: data === "hosted", detail: data && DATA_DETAIL[data] },
    { id: "ai", on: ai !== null, hosted: ai === "hosted", detail: aiDetail(ai) },
    { id: "email", on: email, hosted: false, detail: email ? "Resend" : null },
  ];
}

export function firstMissing(services: Service[]): Service | null {
  return services.find((service) => !service.on) ?? null;
}
