"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { canSee, isActive, NAV } from "./nav";

/** Phone navigation. Hidden by CSS on wider screens. */
export function BottomNav() {
  const pathname = usePathname();
  const { data: session } = useSession();
  return (
    <nav className="ui-bottom-nav" aria-label="Main">
      {NAV.filter((item) => canSee(item, session?.user)).map((item) => (
        <Link key={item.href} href={item.href} aria-current={isActive(item.href, pathname) ? "page" : undefined}>
          <Icon name={item.icon} size={21} />
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
