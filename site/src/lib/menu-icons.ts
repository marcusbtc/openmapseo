import { Building2, CalendarDays, HeartPulse, House, LayoutGrid, MapPinned, Search, Star, Tags } from "lucide-react";

export const MENU_ICONS = {
  menuDashboard: House,
  menuGrid: LayoutGrid,
  menuCompetitors: Building2,
  menuKeywords: Search,
  menuCategories: Tags,
  menuHealth: HeartPulse,
  menuReviews: Star,
  menuPosts: CalendarDays,
  menuLeads: MapPinned,
} as const;

export type MenuItem = keyof typeof MENU_ICONS;
