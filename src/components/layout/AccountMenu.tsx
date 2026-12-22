"use client";

import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { useDismiss } from "@/hooks/use-dismiss";
import { usePush } from "@/hooks/use-push";
import { canSee, SETTINGS, TEAM } from "./nav";

/** The signed-in person and their actions: an avatar in the top bar, a named row in the sidebar. */
export function AccountMenu({ row = false }: { row?: boolean }) {
  const { data: session } = useSession();
  const { state: push, subscribe, unsubscribe } = usePush();
  const { open, setOpen, ref } = useDismiss<HTMLDivElement>();
  const user = session?.user;
  const close = () => setOpen(false);
  const avatar = (
    <span className="ui-avatar">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {user?.image ? <img src={user.image} alt="" /> : (user?.name?.[0] ?? "R").toUpperCase()}
    </span>
  );

  return (
    <div className="ui-menu-wrap" ref={ref}>
      <button type="button" className={row ? "ui-user" : undefined} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={row ? "Your account" : "Account menu"}>
        {avatar}
        {row && <span><strong>{user?.name ?? "You"}</strong><small>{user?.role === "admin" ? "Admin" : "Team member"}</small></span>}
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
          {canSee(SETTINGS, user) && <Link href="/settings" onClick={close}><Icon name="settings" />Settings</Link>}
          {canSee(TEAM, user) && <Link href="/admin" onClick={close}><Icon name="team" />Team access</Link>}
          <hr />
          <button type="button" onClick={() => signOut({ callbackUrl: "/auth/signin" })}><Icon name="signOut" />Sign out</button>
        </div>
      )}
    </div>
  );
}
