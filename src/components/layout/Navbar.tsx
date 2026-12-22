"use client";

import { Icon } from "@/components/ui/Icon";
import { SyncIndicator } from "@/components/vault/SyncIndicator";
import { useUIStore } from "@/store/ui-store";
import { AccountMenu } from "./AccountMenu";

export function Navbar() {
  const { setSearchOpen, darkMode, toggleDarkMode } = useUIStore();
  const themeLabel = darkMode ? "Switch to light mode" : "Switch to dark mode";
  return (
    <div className="ui-topbar">
      <span className="ui-topbar-brand">RM Studio</span>
      <button type="button" className="ui-search-trigger" onClick={() => setSearchOpen(true)}>
        <Icon name="search" size={15} /><span>Search everything</span><kbd>⌘K</kbd>
      </button>
      <SyncIndicator />
      <button type="button" className="ui-icon-btn" onClick={toggleDarkMode} aria-label={themeLabel} title={themeLabel}>
        <Icon name={darkMode ? "sun" : "moon"} size={18} />
      </button>
      <AccountMenu />
    </div>
  );
}
