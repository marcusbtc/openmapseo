import { Hash, MessageCircle, Webhook } from "lucide-react";

import type { WebhookKind } from "./events";

export const KIND_ICONS = { slack: Hash, discord: MessageCircle, webhook: Webhook } as const;
export const KIND_ORDER = ["slack", "discord", "webhook"] as const satisfies readonly WebhookKind[];
