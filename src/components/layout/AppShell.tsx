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
  useEffect(() => setNative("Capacitor" in window), []);
  useVaultSync();
  usePushNotifications();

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
