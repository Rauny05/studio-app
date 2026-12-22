"use client";
import { useState } from "react";
import { useVaultStore } from "@/store/vault-store";
import { useKanbanStore } from "@/store/kanban-store";

export function ConnectVault() {
  const { vaultPath, setVaultPath, setSyncStatus, disconnect } = useVaultStore();
  const { loadFromVault } = useKanbanStore();
  const [inputPath, setInputPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function connect() {
    if (!inputPath.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/vault/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultPath: inputPath.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to connect");
        return;
      }
      setVaultPath(data.vaultPath);
      setSyncStatus("syncing");
      await loadFromVault();
      setSyncStatus("synced");
      setInputPath("");
    } catch {
      setError("Connection failed");
      setSyncStatus("error");
    } finally {
      setLoading(false);
    }
  }

  async function handleDisconnect() {
    await fetch("/api/vault/config", { method: "DELETE" });
    disconnect();
  }

  if (vaultPath) {
    return (
      <div className="st-list">
        <div className="st-item">
          <span><strong className="st-on">Vault connected</strong>{vaultPath}</span>
          <button type="button" className="ui-btn" onClick={handleDisconnect}>Disconnect</button>
        </div>
      </div>
    );
  }

  return (
    <form className="ui-form" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
      <label className="ui-field"><span>Vault folder</span>
        <input type="text" value={inputPath} onChange={(e) => setInputPath(e.target.value)} placeholder="/Users/username/Documents/ObsidianVault" />
      </label>
      {error && <p className="ui-error" role="alert">{error}</p>}
      <div className="ui-row"><button type="submit" className="ui-btn" disabled={loading || !inputPath.trim()}>{loading ? "Connecting…" : "Connect"}</button></div>
    </form>
  );
}
