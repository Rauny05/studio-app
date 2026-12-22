"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Icon } from "@/components/ui/Icon";
import { PageHeader, Tabs } from "@/components/ui/PageHeader";
import type { Script, ScriptDoc } from "@/lib/scripts-store";

function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function saveToObsidian(script: Script, doc: ScriptDoc) {
  const approvedDate = doc.approved_at
    ? new Date(doc.approved_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const content = [
    "---",
    `status: approved`,
    `sender: "${script.sender_name} <${script.sender_email}>"`,
    `campaign: "${script.title}"`,
    `approved: ${approvedDate}`,
    `approved_by: "${doc.approved_by ?? ""}"`,
    `doc_url: "${doc.doc_url}"`,
    "tags: [scripts, approved]",
    "---",
    "",
    `# ${doc.name}`,
    "",
    `**Campaign:** ${script.title}`,
    `**From:** ${script.sender_name} (${script.sender_email})`,
    `**Approved:** ${approvedDate}${doc.approved_by ? ` by ${doc.approved_by}` : ""}`,
    "",
    "## Document",
    "",
    `[Open in Google Docs](${doc.doc_url})`,
    "",
    "## Notes",
    "",
  ].join("\n");

  const noteName = `Scripts/${doc.name.replace(/[/\\:*?"<>|]/g, "-")}`;
  const uri = `obsidian://new?name=${encodeURIComponent(noteName)}&content=${encodeURIComponent(content)}&silent`;
  window.open(uri, "_blank");
}

function ScriptRow({ script, doc, isAdmin, onToggle, onDelete }: {
  script: Script;
  doc: ScriptDoc;
  isAdmin: boolean;
  onToggle: (status: "approved" | "pending") => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const approved = doc.status === "approved";
  return (
    <li className="sc-row">
      <div className="sc-text">
        <a href={doc.doc_url} target="_blank" rel="noopener noreferrer"><strong>{doc.name}</strong><Icon name="external" size={13} /></a>
        <small>{[script.title, script.sender_name || script.sender_email, formatDate(script.received_at)].join(" · ")}</small>
      </div>
      <span className="ui-status" data-status={approved ? "done" : "awaiting-payment"}>
        {approved ? `Approved${doc.approved_by ? ` by ${doc.approved_by.split("@")[0]}` : ""}` : "To review"}
      </span>
      <div className="ui-row">
        {confirming ? (
          <>
            <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="ui-btn ui-btn-danger" onClick={onDelete}>
              {script.docs.length > 1 ? `Delete all ${script.docs.length} from this email` : "Delete"}
            </button>
          </>
        ) : (
          <>
            {approved && <button type="button" className="ui-btn ui-btn-quiet" onClick={() => saveToObsidian(script, doc)}>Save to Obsidian</button>}
            {isAdmin && (approved
              ? <button type="button" className="ui-btn ui-btn-quiet" onClick={() => onToggle("pending")}>Unapprove</button>
              : <button type="button" className="ui-btn" onClick={() => onToggle("approved")}><Icon name="check" />Approve</button>)}
            {isAdmin && <button type="button" className="ui-icon-btn" onClick={() => setConfirming(true)} aria-label={`Delete ${doc.name}`}><Icon name="trash" /></button>}
          </>
        )}
      </div>
    </li>
  );
}

export function ScriptsBoard() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "admin";
  const [scripts, setScripts] = useState<Script[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pending" | "approved">("pending");
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchScripts = useCallback(async () => {
    try {
      const res = await fetch("/api/scripts");
      if (!res.ok) { setError("Couldn't load scripts. Check your connection and refresh."); return; }
      const data = await res.json() as { scripts: Script[] };
      setScripts(data.scripts);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void fetchScripts(); }, [fetchScripts]);
  useEffect(() => {
    const id = setInterval(() => void fetchScripts(), 30_000);
    return () => clearInterval(id);
  }, [fetchScripts]);

  async function handleManualPoll() {
    setPolling(true);
    setError(null);
    try {
      const res = await fetch("/api/gmail/poll-trigger", { method: "POST" });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok) setError(`Couldn't check email: ${data.error ?? `error ${res.status}`}`);
      await new Promise((r) => setTimeout(r, 400));
      await fetchScripts();
    } catch (e) {
      setError(`Couldn't check email: ${String(e)}`);
    } finally {
      setPolling(false);
    }
  }

  async function handleUpdateDoc(scriptId: string, docId: string, status: "approved" | "pending") {
    const res = await fetch(`/api/scripts/${scriptId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, docId }),
    });
    if (res.ok) {
      const data = await res.json() as { script: Script };
      setScripts((prev) => prev.map((s) => s.id === scriptId ? data.script : s));
    } else setError("That didn't save. Try again.");
  }

  async function handleDelete(scriptId: string) {
    const res = await fetch(`/api/scripts/${scriptId}`, { method: "DELETE" });
    if (res.ok) setScripts((prev) => prev.filter((s) => s.id !== scriptId));
    else setError("That didn't delete. Try again.");
  }

  const docs = scripts.flatMap((script) => script.docs.map((doc) => ({ script, doc })));
  const count = (status: ScriptDoc["status"]) => docs.filter(({ doc }) => doc.status === status).length;
  const shown = docs.filter(({ doc }) => filter === "all" || doc.status === filter);

  return (
    <div className="ui-page">
      <PageHeader title="Scripts" sub="Google Docs emailed in for approval">
        <button type="button" className="ui-btn" onClick={handleManualPoll} disabled={polling}>
          <Icon name="refresh" />{polling ? "Checking email…" : "Check email"}
        </button>
      </PageHeader>

      {error && <p className="ui-error" role="alert">{error}</p>}

      <Tabs label="Show scripts" value={filter} onChange={setFilter} items={[
        { key: "pending", label: "To review", count: count("pending") },
        { key: "approved", label: "Approved", count: count("approved") },
        { key: "all", label: "All", count: docs.length },
      ]} />

      {loading ? (
        <div className="ui-skeleton" aria-label="Loading scripts">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div>
      ) : shown.length === 0 ? (
        <div className="ui-empty">
          {docs.length
            ? <p>{filter === "pending" ? "Nothing waiting for review." : "No approved scripts yet."}</p>
            : <p>No scripts yet. Email raunaq@rmmedia.in with “Scripts to check” in the subject and the docs appear here.</p>}
        </div>
      ) : (
        <ul className="ui-card sc-list">
          {shown.map(({ script, doc }) => (
            <ScriptRow key={doc.id} script={script} doc={doc} isAdmin={isAdmin}
              onToggle={(status) => handleUpdateDoc(script.id, doc.id, status)} onDelete={() => handleDelete(script.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}
