"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { useUIStore } from "@/store/ui-store";
import { AccountMenu } from "./AccountMenu";
import { canSee, isActive, NAV, SETTINGS, TEAM } from "./nav";

/** Desktop navigation. Phones use BottomNav instead. */
export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useUIStore();
  const { data: session } = useSession();
  const pathname = usePathname();

  const link = (item: (typeof NAV)[number]) => canSee(item, session?.user) && (
    <Link key={item.href} href={item.href} className="ui-nav-item"
      aria-current={isActive(item.href, pathname) ? "page" : undefined}>
      <Icon name={item.icon} size={17} />
      <span>{item.label}</span>
    </Link>
  );

  return (
    <aside className="ui-sidebar" data-collapsed={sidebarCollapsed}>
      <div className="ui-brand"><b>RM</b><span>RM Studio</span></div>
      <nav aria-label="Main">{NAV.map(link)}</nav>
      <nav aria-label="Workspace" className="ui-nav-bottom">
        {link(SETTINGS)}
        {link(TEAM)}
        <button type="button" className="ui-nav-item ui-nav-toggle" onClick={toggleSidebar} aria-expanded={!sidebarCollapsed}>
          <Icon name="sidebar" size={17} />
          <span>{sidebarCollapsed ? "Expand menu" : "Collapse menu"}</span>
        </button>
      </nav>
      <div className="ui-sidebar-user"><AccountMenu row /></div>
    </aside>
  );
}
