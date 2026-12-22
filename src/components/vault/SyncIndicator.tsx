"use client";
import { useVaultStore } from "@/store/vault-store";

const STATUS_CONFIG = {
  synced: { label: "Synced", work: "done" },
  syncing: { label: "Syncing…", work: "progress" },
  error: { label: "Sync error", work: "error" },
  connecting: { label: "Connecting…", work: "progress" },
  disconnected: { label: "", work: "" },
};

export function SyncIndicator() {
  const { syncStatus, vaultPath } = useVaultStore();
  if (!vaultPath) return null;
  const { label, work } = STATUS_CONFIG[syncStatus];
  if (!label) return null;
  return <span className="ui-status" data-work={work} title={`Obsidian vault: ${vaultPath}`}>{label}</span>;
}
