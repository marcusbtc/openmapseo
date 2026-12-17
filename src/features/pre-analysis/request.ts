import { z } from "zod";

import { isPlaceId, type ParsedRequest } from "./types";

const schema = z.object({
  placeId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,200}$/, "The Place ID needs 8 to 200 letters or numbers."),
  profundidade: z.enum(["rapida", "completa"]),
  esconderPendencias: z.boolean(),
});

export function requestOf(raw: unknown): ParsedRequest {
  const read = schema.safeParse(raw);
  if (!read.success) {
    return { ok: false, mensagem: read.error.issues[0]?.message ?? "Check the fields." };
  }
  if (!isPlaceId(read.data.placeId)) {
    return { ok: false, mensagem: "The Place ID needs 8 to 200 letters or numbers." };
  }
  return {
    ok: true,
    pedido: {
      placeId: read.data.placeId,
      profundidade: read.data.profundidade,
      esconderPendencias: read.data.esconderPendencias,
    },
  };
}
