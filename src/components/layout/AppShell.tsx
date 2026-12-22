"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { UIStoreProvider, useUIStore } from "@/store/ui-store";
import { Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import { BottomNav } from "./BottomNav";
import { QuickAdd } from "@/components/quick-add/QuickAdd";
import { Search } from "@/components/search/Search";
import { useVaultSync } from "@/hooks/useVaultSync";
import { CloudSync } from "@/components/sync/CloudSync";
import { usePushNotifications } from "@/hooks/usePushNotifications";

function Shell({ children }: { children: React.ReactNode }) {
  const { sidebarCollapsed } = useUIStore();
  const pathname = usePathname();
  // The Android app always uses the phone layout, whatever the screen width.
  const [native, setNative] = useState(false);
  // Hosted inside the RM Studio Command Center shell (same-origin frame at /studio/...): that shell
  // already provides navigation, so this one drops its own chrome. Standalone use is unchanged.
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const isNative = "Capacitor" in window;
    setNative(isNative);
    let framed = false;
    try { framed = window.self !== window.top && window.top?.location.origin === window.location.origin; } catch { framed = false; }
    setEmbedded(framed);
    // Opened directly in a browser tab: move into the single RM Studio shell instead of running a second UI.
    // The Capacitor Android wrapper keeps its own native shell.
    if (!framed && !isNative) {
      const { pathname: path, search } = window.location;
      window.location.replace(path === "/dashboard" ? "/home" : `/studio${path}${search}`);
    }
  }, []);
  useVaultSync();
  usePushNotifications();

  if (embedded) {
    return (
      <div className="app-shell" data-embedded="true" style={{ display: "block", minHeight: "100vh" }}>
        <main className="app-content" id="content">{children}</main>
        <QuickAdd showButton={pathname.startsWith("/projects/")} />
        <Search />
        <CloudSync />
      </div>
    );
  }

  return (
    <div className="app-shell" data-sidebar-collapsed={sidebarCollapsed} data-native={native}>
      <a href="#content" className="ui-skip">Skip to content</a>
      <Sidebar />
      <div className="app-main">
        <Navbar />
        <main className="app-content" id="content">{children}</main>
        <BottomNav />
      </div>
      <QuickAdd showButton={pathname.startsWith("/projects/")} />
      <Search />
      <CloudSync />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <UIStoreProvider>
      <Shell>{children}</Shell>
    </UIStoreProvider>
  );
}
