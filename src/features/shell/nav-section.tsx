"use client";

import { ChevronDown } from "lucide-react";
import { useId, type MouseEvent } from "react";

import { adminRoute } from "@/features/admin/admin";
import { BetaBadge } from "@/ui/app/beta-badge";
import { useClosedSection } from "./closed-sections";
import { AppIcon, type IconName } from "@/ui/app/icons";
import { MenuLink } from "@/ui/app/menu-link";

type NavItem = { href: string; label: string; icon: IconName };
export type NavGroup = { id: string; label: string | null; items: NavItem[] };

type NavSectionProps = {
  group: NavGroup;
  current: string | undefined;
  openHref: (href: string) => string;
  iconsOnly: boolean;
};

export function NavSection({ group, current, openHref, iconsOnly }: NavSectionProps) {
  const listId = useId();
  const { closed, toggle } = useClosedSection(group.id);

  function toggleInView(event: MouseEvent<HTMLButtonElement>) {
    const section = event.currentTarget.parentElement;
    toggle();
    requestAnimationFrame(() => section?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <div className="cx-nav-group" data-closed={group.label && closed ? "true" : undefined}>
      {group.label ? (
        <button type="button" className="cx-nav-label" aria-expanded={!closed} aria-controls={listId} onClick={toggleInView}>
          {group.label}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      ) : null}
      <ul id={listId}>
        {group.items.map((item) => (
          <li key={item.href}>
            <MenuLink
              href={openHref(item.href)}
              className="cx-nav-item"
              aria-label={iconsOnly ? item.label : undefined}
              title={iconsOnly ? item.label : undefined}
              aria-current={item.href === current ? "page" : undefined}
            >
              <span className="cx-nav-icon">
                <AppIcon name={item.icon} size={18} />
              </span>
              <span>{item.label}</span>
              {adminRoute(item.href) ? <BetaBadge /> : null}
            </MenuLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
