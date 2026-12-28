import { Briefcase, Eye, KeyRound, PencilLine, type LucideIcon } from "lucide-react";

import type { TeamRole } from "@/platform/auth/roles";

const ICONS: Record<TeamRole, LucideIcon> = { dono: KeyRound, gerente: Briefcase, analista: PencilLine, leitor: Eye };

export function RoleIcon({ role, size = 20 }: { role: TeamRole; size?: number }) {
  const Icon = ICONS[role];
  return <Icon size={size} aria-hidden="true" />;
}
