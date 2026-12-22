import type { MenuBusiness } from "@/ui/app/business-switcher";
import type { IconName } from "@/ui/app/icons";

export type CommandNavItem = {
  href: string;
  label: string;
  group: string;
  icon: IconName;
};

export type CommandEntry = {
  id: string;
  kind: "page" | "business";
  label: string;
  subtitle: string;
  icon: IconName;
  href?: string;
  businessId?: string;
  primary?: boolean;
};

export function findEntries({
  items,
  businesses,
  query,
  businessFallback,
}: {
  items: CommandNavItem[];
  businesses: MenuBusiness[];
  query: string;
  businessFallback: string;
}): CommandEntry[] {
  const q = query.trim().toLowerCase();
  const pages: CommandEntry[] = items
    .filter((it) => !q || it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q) || it.href.toLowerCase().includes(q))
    .map((it) => ({
      id: `page:${it.href}`,
      kind: "page",
      label: it.label,
      subtitle: it.group,
      icon: it.icon,
      href: it.href,
    }));
  const matches: CommandEntry[] = businesses
    .filter((b) => !q || b.name.toLowerCase().includes(q) || (b.city ?? "").toLowerCase().includes(q))
    .map((b) => ({
      id: `biz:${b.id}`,
      kind: "business",
      label: b.name,
      subtitle: b.city ?? businessFallback,
      icon: "mapPins",
      businessId: b.id,
      primary: b.primary,
    }));
  return [...pages, ...matches];
}
