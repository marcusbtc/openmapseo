export const PUBLISH_ERRORS = [
  "token",
  "permissao",
  "api_desligada",
  "limite",
  "recusado",
  "nao_encontrado",
  "indisponivel",
  "nao_editavel",
  "nada_mudou",
  "interrompido",
  "texto_vazio",
  "texto_longo",
  "cta_invalido",
  "cta_url",
  "imagem_url",
  "business_missing",
  "business_inactive",
  "business_unlinked",
  "business_choose",
] as const;

export type PublishErrorKey = (typeof PUBLISH_ERRORS)[number];

export function publishErrorKey(code: string | null | undefined): PublishErrorKey {
  return code && (PUBLISH_ERRORS as readonly string[]).includes(code) ? (code as PublishErrorKey) : "indisponivel";
}
