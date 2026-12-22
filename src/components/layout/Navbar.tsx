"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { SyncIndicator } from "@/components/vault/SyncIndicator";
import { useUIStore } from "@/store/ui-store";
import { usePush } from "@/hooks/use-push";
import { canSee, SETTINGS, TEAM } from "./nav";

function AccountMenu() {
  const { data: session } = useSession();
  const { state: push, subscribe, unsubscribe } = usePush();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const user = session?.user;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="ui-menu-wrap" ref={ref}>
      <button type="button" className="ui-avatar" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Account menu">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {user?.image ? <img src={user.image} alt="" /> : (user?.name?.[0] ?? "R").toUpperCase()}
      </button>
      {open && (
        <div className="ui-menu">
          <div className="ui-menu-user"><strong>{user?.name ?? "You"}</strong><span>{user?.email}</span></div>
          {push !== "unsupported" && (
            <button type="button" disabled={push === "loading" || push === "denied"}
              onClick={() => (push === "subscribed" ? unsubscribe() : subscribe())}>
              <Icon name="bell" />
              {push === "subscribed" ? "Turn off reminders" : push === "denied" ? "Reminders blocked in browser" : "Turn on go-live reminders"}
            </button>
          )}
          {canSee(SETTINGS, user) && <Link href="/settings" onClick={() => setOpen(false)}><Icon name="settings" />Settings</Link>}
          {canSee(TEAM, user) && <Link href="/admin" onClick={() => setOpen(false)}><Icon name="team" />Team access</Link>}
          <button type="button" onClick={() => signOut({ callbackUrl: "/auth/signin" })}><Icon name="signOut" />Sign out</button>
        </div>
      )}
    </div>
  );
}

export function Navbar() {
  const { setSearchOpen, darkMode, toggleDarkMode } = useUIStore();
  const themeLabel = darkMode ? "Switch to light mode" : "Switch to dark mode";
  return (
    <div className="ui-topbar">
      <span className="ui-topbar-brand">RM Studio</span>
      <button type="button" className="ui-search-trigger" onClick={() => setSearchOpen(true)}>
        <Icon name="search" /><span>Search everything</span><kbd>⌘K</kbd>
      </button>
      <SyncIndicator />
      <button type="button" className="ui-icon-btn" onClick={toggleDarkMode} aria-label={themeLabel} title={themeLabel}>
        <Icon name={darkMode ? "sun" : "moon"} size={18} />
      </button>
      <AccountMenu />
    </div>
  );
}
