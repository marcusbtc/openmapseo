export const SERVICE_IDS = ["google", "data", "ai", "email"] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];
export type ServerServiceId = Extract<ServiceId, "google" | "data">;

export type Service = { id: ServiceId; on: boolean; detail: string | null };

export type ServiceState = {
  google: boolean;
  data: boolean;
  ai: { name: string; model: string | null } | null;
  email: boolean;
};

export const SERVER_VARIABLES: Record<ServerServiceId, readonly string[]> = {
  google: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  data: ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"],
};

export function isServerService(id: ServiceId): id is ServerServiceId {
  return id in SERVER_VARIABLES;
}

export function listServices(state: ServiceState): Service[] {
  return [
    { id: "google", on: state.google, detail: null },
    { id: "data", on: state.data, detail: state.data ? "DataForSEO" : null },
    { id: "ai", on: state.ai !== null, detail: state.ai ? [state.ai.name, state.ai.model].filter(Boolean).join(" · ") : null },
    { id: "email", on: state.email, detail: state.email ? "Resend" : null },
  ];
}

export function firstMissing(services: Service[]): Service | null {
  return services.find((service) => !service.on) ?? null;
}
