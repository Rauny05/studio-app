import type { Session } from "next-auth";
import type { IconName } from "@/components/ui/Icon";

interface NavItem { label: string; href: string; icon: IconName; permission: string }

export const NAV: NavItem[] = [
  { label: "Today", href: "/dashboard", icon: "today", permission: "dashboard" },
  { label: "Deliverables", href: "/deliverables", icon: "deliverables", permission: "deliverables" },
  { label: "Scripts", href: "/scripts", icon: "scripts", permission: "projects" },
];

export const SETTINGS: NavItem = { label: "Settings", href: "/settings", icon: "settings", permission: "settings" };
export const TEAM: NavItem = { label: "Team access", href: "/admin", icon: "team", permission: "admin" };

/** Until the session has loaded everything shows; the server still checks each page. */
export function canSee(item: NavItem, user: Session["user"] | undefined): boolean {
  if (!user) return item !== TEAM;
  if (user.role === "admin") return true;
  const perms = user.permissions ?? [];
  return perms.includes(item.permission) || perms.includes(`${item.permission}:view`);
}

export const isActive = (href: string, pathname: string) => pathname === href || pathname.startsWith(`${href}/`);
