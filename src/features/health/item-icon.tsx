import { AlignLeft, BadgeCheck, Briefcase, Clock, Globe, Image as ImageIcon, Images, MapPin, Phone, SlidersHorizontal, Tag } from "lucide-react";
import type { ComponentType } from "react";

import type { IdItem } from "./health";

const ICON: Record<IdItem, ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: "true" }>> = {
  reivindicado: BadgeCheck,
  categoria: Tag,
  descricao: AlignLeft,
  telefone: Phone,
  site: Globe,
  horario: Clock,
  endereco: MapPin,
  capa: ImageIcon,
  fotos: Images,
  servicos: Briefcase,
  atributos: SlidersHorizontal,
};

export function ItemIcon({ id, size = 16 }: { id: IdItem; size?: number }) {
  const Icon = ICON[id];
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}
