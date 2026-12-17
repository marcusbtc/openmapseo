import { z } from "zod";

import { englishTranslator, type Translate } from "@/platform/i18n/translator";

export type SystemResult = { ok: boolean; message: string };

export type SystemDeps = {
  isAdmin: () => Promise<boolean>;
  renameAccount: (name: string) => Promise<void>;
  saveGeneralConfig: (c: { appUrl: string }) => Promise<void>;
};

const format = (t: Translate) =>
  z.object({
    company: z.string().trim().min(2, t("digaEmpresa")).max(80),
    appUrl: z.union([z.literal(""), z.string().trim().url(t("enderecoInvalido"))]),
  });

export async function saveSystem(
  input: Record<string, unknown>,
  deps: SystemDeps,
  t: Translate = englishTranslator("servidor.conta"),
): Promise<SystemResult> {
  if (!(await deps.isAdmin())) return { ok: false, message: t("soAdmin") };
  const r = format(t).safeParse(input);
  if (!r.success) return { ok: false, message: r.error.issues[0]?.message ?? t("confiraCampos") };
  await deps.renameAccount(r.data.company);
  await deps.saveGeneralConfig({ appUrl: r.data.appUrl.replace(/\/+$/, "") });
  return { ok: true, message: t("salvo") };
}
