export const SETUP_STEPS = [{ id: "business" }, { id: "ready" }] as const;

export type SetupStepId = (typeof SETUP_STEPS)[number]["id"];
