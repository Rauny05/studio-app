"use client";

import { useState, useEffect, useMemo, useRef, useCallback, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import type { DeliverableRow, DeliverableItem, ActivityEntry } from "@/app/api/deliverables/route";
import { mergeSheetRow } from "@/lib/deliverable-merge";
import { usePermission } from "@/hooks/use-permission";

// ── Deliverable-type helpers ──────────────────────────────────────────────────

function inferType(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("reel"))                                      return "reel";
  if (l.includes("stor"))                                      return "story";
  if (l.includes("youtube") || (l.includes("video") && !l.includes("stor"))) return "youtube";
  if (l.includes("podcast") || l.includes("episode"))         return "podcast";
  if (l.includes("post") || l.includes("ig ") || l.includes("instagram")) return "post";
  return "general";
}

const TYPE_META: Record<string, { subject: string; linkLabel: string }> = {
  reel:    { subject: "Reel posted",        linkLabel: "Reel link"    },
  story:   { subject: "Story uploaded",     linkLabel: "Story link"   },
  youtube: { subject: "Video published",    linkLabel: "Video link"   },
  post:    { subject: "Post live",          linkLabel: "Post link"    },
  podcast: { subject: "Episode released",   linkLabel: "Episode link" },
  general: { subject: "Deliverable posted", linkLabel: "Link"         },
};

function generateEmailText({
  brand, deliverableName, deliverableType, currentDate,
  liveUrl, creatorName, agencyName, allDeliverables,
}: {
  brand: string; deliverableName: string; deliverableType: string;
  currentDate: string; liveUrl: string; creatorName: string;
  agencyName: string; allDeliverables: Array<{ label: string; status: string }>;
}): string {
  const meta   = TYPE_META[deliverableType] ?? TYPE_META.general;
  const byline = [creatorName, agencyName].filter(Boolean).join(" - ");
  // "Samsung circle to search reel posted (1 June 2026)"
  const headline = `${brand} ${deliverableName} posted (${currentDate})`;
  const list = allDeliverables
    .map((d) => `${d.label} - ${d.status === "Completed" ? "Completed" : "Pending"}`)
    .join("\n");
  return `Hi Salil,

${headline}

${meta.linkLabel}: ${liveUrl || ""}

List of all deliverables${byline ? ` from ${byline}` : ""}
${list}

Thanks`.trim();
}

function fmtDate(iso: string): string {
  try { return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); }
  catch { return ""; }
}

function stableId(rowId: string, idx: number): string {
  return `${rowId}-del-${idx}`;
}

const POLL_INTERVAL = 30_000;

const STATUS_CONFIG = {
  pending:           { label: "Pending",          stripeColor: "#737373" },
  "in-progress":     { label: "In Progress",      stripeColor: "#f59e0b" },
  "awaiting-payment":{ label: "Awaiting Payment", stripeColor: "#3b82f6" },
  done:              { label: "Done",             stripeColor: "#22c55e" },
};

const PAYMENT_STEPS = ["Email", "50%", "Paid"];

function rowTexts(row: DeliverableRow): string[] {
  return [row.pnNo, row.brand, row.poc, row.note, row.invoiceNumber, ...row.deliverables.map((d) => d.label)]
    .filter((t): t is string => !!t);
}
function mentionsTbts(row: DeliverableRow): boolean {
  return rowTexts(row).some((t) => /\bTBTS\b/i.test(t));
}
function mentionsCollab(row: DeliverableRow): boolean {
  return rowTexts(row).some((t) => /collab/i.test(t));
}
function Tag({ label, kind }: { label: string; kind: "tbts" | "collab" }) {
  return <span className={`dl-tag dl-tag-${kind}`} title={label}>{label}</span>;
}

// Hardcoded agency chips — order is display order
const AGENCY_CHIPS = ["LWT", "Momentum", "Jonathan/Pianosa", "Sociowash", "Socialcurrent"];

// Match a row against an agency chip label — checks pocName AND pocCompany,
// splits "Jonathan/Pianosa" into ["jonathan","pianosa"] and tests each part
function matchesAgency(row: DeliverableRow, agency: string): boolean {
  const parts = agency.toLowerCase().split("/").map((p) => p.trim());
  const n = row.pocName.toLowerCase();
  const c = row.pocCompany.toLowerCase();
  return parts.some((p) => n.includes(p) || c.includes(p));
}

function computeStatus(
  deliverables: DeliverableItem[],
  payment100: boolean
): DeliverableRow["overallStatus"] {
  if (!deliverables.length) return "pending";
  const allDone = deliverables.every((d) => d.status === "Completed");
  if (allDone && payment100) return "done";
  if (allDone) return "awaiting-payment";
  if (deliverables.some((d) => d.status === "Completed")) return "in-progress";
  return "pending";
}

// ── Highlight ─────────────────────────────────────────────────────────────────
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="dl-highlight">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function generatePnNo(existingRows: DeliverableRow[]): string {
  const now = new Date();
  const months = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const mon = months[now.getMonth()];
  const yr  = String(now.getFullYear()).slice(-2);
  const prefix = `${mon}${yr}-`;
  const taken = new Set(
    existingRows
      .filter((r) => r.pnNo.toUpperCase().startsWith(prefix))
      .map((r) => parseInt(r.pnNo.split("-")[1] ?? "0", 10))
      .filter((n) => !isNaN(n))
  );
  let n = 1;
  while (taken.has(n)) n++;
  return `${prefix}${String(n).padStart(2, "0")}`;
}

// ── Create Deliverable Modal ──────────────────────────────────────────────────

function CreateDeliverableModal({
  allRows,
  onClose,
  onCreate,
}: {
  allRows: DeliverableRow[];
  onClose: () => void;
  onCreate: (row: DeliverableRow) => Promise<void>;
}) {
  const suggestedPn = useMemo(() => generatePnNo(allRows), [allRows]);
  const [pnNo,       setPnNo]       = useState(suggestedPn);
  const [brand,      setBrand]      = useState("");
  const [pocName,    setPocName]    = useState("");
  const [pocCompany, setPocCompany] = useState("");
  const [note,       setNote]       = useState("");
  const [deliverables, setDeliverables] = useState<DeliverableItem[]>([]);
  const [paymentStep,  setPaymentStep]  = useState<DeliverableRow["paymentStep"]>(0);
  const [newDel, setNewDel] = useState("");
  const [saving, setSaving] = useState(false);
  const newDelRef = useRef<HTMLInputElement>(null);
  const brandRef  = useRef<HTMLInputElement>(null);

  useEffect(() => {
    brandRef.current?.focus();
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function addDeliverable() {
    const label = newDel.trim();
    if (!label) return;
    setDeliverables((prev) => [...prev, { label, status: "Pending" }]);
    setNewDel("");
    newDelRef.current?.focus();
  }

  function toggleDel(i: number) {
    setDeliverables((prev) =>
      prev.map((d, idx) =>
        idx === i ? { ...d, status: d.status === "Completed" ? "Pending" : "Completed" } : d
      )
    );
  }

  function removeDel(i: number) {
    setDeliverables((prev) => prev.filter((_, idx) => idx !== i));
  }

  function togglePaymentStep(step: number) {
    setPaymentStep((prev) => (prev === step + 1 ? step : step + 1) as DeliverableRow["paymentStep"]);
  }

  const overallStatus = computeStatus(deliverables, paymentStep >= 3);

  async function handleCreate() {
    if (!brand.trim()) { brandRef.current?.focus(); return; }
    setSaving(true);
    const row: DeliverableRow = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      pnNo: pnNo.trim() || suggestedPn,
      brand: brand.trim(),
      deliverables,
      poc: pocName.trim(),
      pocName: pocName.trim(),
      pocCompany: pocCompany.trim(),
      emailSent:  paymentStep >= 1,
      advance50:  paymentStep >= 2,
      payment100: paymentStep >= 3,
      invoiceNumber: "",
      note: note.trim(),
      paymentStep,
      overallStatus,
      month: (() => {
        const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        const d = new Date();
        return `${months[d.getMonth()]} ${d.getFullYear()}`;
      })(),
    };
    try {
      await onCreate(row);
      onClose();
    } catch {
      setSaving(false);
    }
  }

  const canSave = brand.trim().length > 0;

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dl-modal-panel dl-create-panel">

        {/* Header */}
        <div className="dl-modal-header">
          <div className="dl-modal-header-left" style={{ gap: 8 }}>
            {/* Editable PN badge */}
            <span className="dl-pn-badge" style={{ cursor: "text" }}>
              <span className="dl-pn-dot" data-status={overallStatus} />
              <input
                className="dl-create-pn-input"
                value={pnNo}
                onChange={(e) => setPnNo(e.target.value.toUpperCase())}
                placeholder={suggestedPn}
                title="Edit project number"
              />
            </span>
            <span className="dl-status-pill" data-status={overallStatus}>
              {STATUS_CONFIG[overallStatus].label}
            </span>
            <span className="dl-create-new-badge">New card</span>
          </div>
          <button className="kanban-icon-btn" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="dl-modal-body">

          {/* Brand name — most important field */}
          <input
            ref={brandRef}
            className="dl-create-brand-input"
            placeholder="Brand / client name…"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") newDelRef.current?.focus(); }}
          />

          {/* POC row */}
          <div className="dl-create-poc-row">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4, flexShrink: 0 }}>
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
            </svg>
            <input
              className="dl-create-poc-input"
              placeholder="POC name…"
              value={pocName}
              onChange={(e) => setPocName(e.target.value)}
            />
            <span className="dl-create-poc-sep">·</span>
            <input
              className="dl-create-poc-input"
              placeholder="Company / agency…"
              value={pocCompany}
              onChange={(e) => setPocCompany(e.target.value)}
            />
          </div>

          {/* Deliverables */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">
              Deliverables
              <span className="dl-modal-section-hint">
                {deliverables.length === 0 ? "Tap chip to mark done" : deliverables.every((d) => d.status === "Completed") ? "✓ All done" : "Tap to mark done"}
              </span>
            </div>
            <div className="dl-modal-chips">
              {deliverables.map((item, i) => {
                const done = item.status === "Completed";
                return (
                  <button
                    key={i}
                    className={`dl-modal-chip ${done ? "done" : "pending"}`}
                    onClick={() => toggleDel(i)}
                    title={done ? "Mark as pending" : "Mark as done"}
                  >
                    <span className="dl-chip-dot" data-done={done} />
                    {item.label}
                    {done ? (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity={0.5}>
                        <circle cx="12" cy="12" r="9" />
                      </svg>
                    )}
                    <span
                      className="dl-chip-remove"
                      role="button"
                      aria-label="Remove"
                      onClick={(e) => { e.stopPropagation(); removeDel(i); }}
                    >×</span>
                  </button>
                );
              })}

              {/* Ghost chip input */}
              <div className="dl-chip-ghost-wrap">
                <input
                  ref={newDelRef}
                  className="dl-chip-ghost-input"
                  placeholder="+ Add deliverable…"
                  value={newDel}
                  onChange={(e) => setNewDel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addDeliverable();
                    if (e.key === "Escape") setNewDel("");
                  }}
                />
              </div>
            </div>
          </div>

          {/* Payment */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">
              Payment
              <span className="dl-modal-section-hint">Tap to advance</span>
            </div>
            <div className="dl-payment" style={{ gap: 4 }}>
              {PAYMENT_STEPS.map((step, i) => (
                <div key={step} className="dl-payment-step">
                  <button
                    className="dl-modal-payment-btn"
                    style={i < paymentStep ? { background: "#22c55e", borderColor: "#22c55e" } : {}}
                    onClick={() => togglePaymentStep(i)}
                    title={`Toggle: ${step}`}
                  >
                    {i < paymentStep && (
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                  <span className="dl-payment-label" data-active={i < paymentStep}>{step}</span>
                  {i < PAYMENT_STEPS.length - 1 && (
                    <div className="dl-payment-line" data-active={i + 1 <= paymentStep} />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">Notes</div>
            <textarea
              className="dl-modal-notes-input"
              placeholder="Add notes, deliverable specs, shoot details…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="dl-modal-footer">
          <button className="kanban-btn-secondary" onClick={onClose}>Cancel</button>
          <button
            className="kanban-btn-primary"
            disabled={!canSave || saving}
            onClick={handleCreate}
            style={{ minWidth: 120 }}
          >
            {saving ? "Saving…" : "Save card"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Deliverable Modal ─────────────────────────────────────────────────────────
export function DeliverableModal({
  row,
  onClose,
  onSave,
  onDelete,
  hiddenFromApp = false,
  onUnhide,
  readOnly = false,
}: {
  row: DeliverableRow;
  onClose: () => void;
  onSave: (updated: DeliverableRow) => Promise<void>;
  onDelete?: () => Promise<void>;
  hiddenFromApp?: boolean;
  onUnhide?: () => Promise<void>;
  readOnly?: boolean;
}) {
  const isSheetRow = !row.id.startsWith("local-");
  const { data: session } = useSession();
  const userEmail = session?.user?.email ?? session?.user?.name ?? "unknown";

  const [local, setLocal] = useState<DeliverableRow>({
    ...row,
    deliverables: row.deliverables.map((d, i) => ({ ...d, id: d.id ?? stableId(row.id, i) })),
  });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "ok" | "error">("idle");
  const [sheetState, setSheetState] = useState<"idle" | "syncing" | "ok" | "error" | "setup">("idle");
  const [newDel, setNewDel] = useState("");
  const newDelRef = useRef<HTMLInputElement>(null);
  const [pnCopied, setPnCopied] = useState(false);
  const [completionTarget, setCompletionTarget] = useState<{ item: DeliverableItem; index: number } | null>(null);

  function copyPn() {
    navigator.clipboard.writeText(local.pnNo.toUpperCase()).then(() => {
      setPnCopied(true);
      setTimeout(() => setPnCopied(false), 1800);
    });
  }

  const status = STATUS_CONFIG[local.overallStatus];

  function toggleChip(i: number) {
    setLocal((prev) => {
      const deliverables = prev.deliverables.map((d, idx) =>
        idx === i ? { ...d, status: (d.status === "Completed" ? "Pending" : "Completed") as DeliverableItem["status"] } : d
      );
      const overallStatus = computeStatus(deliverables, prev.payment100);
      return { ...prev, deliverables, overallStatus };
    });
  }

  function removeChip(i: number) {
    setLocal((prev) => {
      const deliverables = prev.deliverables.filter((_, idx) => idx !== i);
      return { ...prev, deliverables, overallStatus: computeStatus(deliverables, prev.payment100) };
    });
  }

  function addDeliverable() {
    const label = newDel.trim();
    if (!label) return;
    setLocal((prev) => {
      const deliverables = [...prev.deliverables, { label, status: "Pending" as DeliverableItem["status"] }];
      return { ...prev, deliverables, overallStatus: computeStatus(deliverables, prev.payment100) };
    });
    setNewDel("");
    newDelRef.current?.focus();
  }

  function togglePaymentStep(step: number) {
    setLocal((prev) => {
      const newStep = (prev.paymentStep === step + 1 ? step : step + 1) as DeliverableRow["paymentStep"];
      const emailSent = newStep >= 1;
      const advance50 = newStep >= 2;
      const payment100 = newStep >= 3;
      return { ...prev, paymentStep: newStep, emailSent, advance50, payment100, overallStatus: computeStatus(prev.deliverables, payment100) };
    });
  }

  async function handleSaveLocal() {
    setSaveState("saving");
    try {
      await onSave(local);
      setSaveState("ok");
      setTimeout(() => setSaveState("idle"), 1800);
    } catch {
      setSaveState("error");
      setTimeout(() => setSaveState("idle"), 2000);
    }
  }

  function handleSyncToSheet() {
    setSheetState("syncing");
    fetch("/api/deliverables/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(local),
    })
      .then((res) => res.json())
      .then((json) => {
        if (json.setup) { setSheetState("setup"); return; }
        setSheetState("ok");
        setTimeout(() => setSheetState("idle"), 2000);
      })
      .catch(() => {
        setSheetState("error");
        setTimeout(() => setSheetState("idle"), 2000);
      });
  }

  async function handleCompletionConfirm(url: string) {
    if (!completionTarget) return;
    const { item, index } = completionTarget;
    const now = new Date().toISOString();
    const updatedDeliverables = local.deliverables.map((d, idx) =>
      idx === index
        ? { ...d, status: "Completed" as const, completedAt: now, completedBy: userEmail, publishedUrl: url || d.publishedUrl, emailDrafted: true }
        : d
    );
    const newEntries: ActivityEntry[] = [
      { type: "deliverable_completed", message: `${item.label} marked complete`, deliverableId: item.id, deliverableLabel: item.label, createdAt: now },
      ...(url ? [{ type: "url_added" as const, message: `Live URL added for ${item.label}`, deliverableId: item.id, deliverableLabel: item.label, createdAt: now }] : []),
      { type: "email_generated", message: `Completion email generated for ${item.label}`, deliverableId: item.id, deliverableLabel: item.label, createdAt: now },
    ];
    const updatedRow: DeliverableRow = {
      ...local,
      deliverables: updatedDeliverables,
      activityLog: [...(local.activityLog ?? []), ...newEntries],
      overallStatus: computeStatus(updatedDeliverables, local.payment100),
    };
    setLocal(updatedRow);
    setCompletionTarget(null);
    // Auto-save to Redis
    setSaveState("saving");
    try { await onSave(updatedRow); setSaveState("ok"); setTimeout(() => setSaveState("idle"), 1800); }
    catch { setSaveState("error"); setTimeout(() => setSaveState("idle"), 2000); }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape" && !completionTarget) onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, completionTarget]);

  const hasChanges = JSON.stringify(local) !== JSON.stringify(row);
  const allDone = local.deliverables.length > 0 && local.deliverables.every((d) => d.status === "Completed");

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dl-modal-panel">

        {/* Header */}
        <div className="dl-modal-header">
          <div className="dl-modal-header-left">
            <span className="dl-pn-badge">
              <span className="dl-pn-dot" data-status={local.overallStatus} />
              {local.pnNo.toUpperCase()}
              <button
                className="dl-pn-copy-btn"
                onClick={copyPn}
                title="Copy PN"
                aria-label="Copy PN number"
              >
                {pnCopied ? (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
              </button>
            </span>
            {local.campaignStatus && (
              <span className="dl-campaign-pill" data-state={local.campaignStatus}>{local.campaignStatus}</span>
            )}
            <span className="dl-status-pill" data-status={local.overallStatus}>
              {status.label}
            </span>
            {readOnly && (
              <span className="dl-readonly-pill">View only</span>
            )}
            {!readOnly && hasChanges && (
              <span className="dl-modal-unsaved">● unsaved</span>
            )}
          </div>
          <button className="kanban-icon-btn" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="dl-modal-body">
          <h2 className="dl-modal-brand">{local.brand}</h2>

          {/* POC */}
          {local.pocName && (
            <div className="dl-poc" style={{ marginBottom: 4 }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
              </svg>
              <span className="dl-poc-name">{local.pocName}</span>
              {local.pocCompany && <span className="dl-poc-company">{local.pocCompany}</span>}
            </div>
          )}

          {/* Deliverables — per-item rows with completion flow */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">
              Deliverables
              <span className="dl-modal-section-hint">
                {allDone ? "✓ All done" : `${local.deliverables.filter(d => d.status === "Completed").length}/${local.deliverables.length} done`}
              </span>
            </div>

            {/* All-done banner */}
            {allDone && !local.payment100 && !readOnly && (
              <div className="dl-all-done-banner">
                <span>🎉 All deliverables completed!</span>
                <button
                  className="dl-all-done-cta"
                  onClick={() => setLocal((prev) => ({ ...prev, paymentStep: 1 as 0|1|2|3, emailSent: true, overallStatus: "awaiting-payment" }))}
                >
                  → Mark Awaiting Payment
                </button>
              </div>
            )}

            <div className="dl-item-list">
              {local.deliverables.map((item, i) => {
                const done = item.status === "Completed";
                const itemType = item.type ?? inferType(item.label);
                return (
                  <div key={i} className={`dl-item-row${done ? " done" : ""}`}>
                    <div className="dl-item-row-left">
                      <span className="dl-chip-dot" data-done={done} />
                      <span className="dl-item-label">{item.label}</span>
                      <span className="dl-item-type-tag">{itemType}</span>
                    </div>
                    <div className="dl-item-row-right">
                      {done ? (
                        <>
                          <span className="dl-item-status-badge done">
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                            Completed
                          </span>
                          {item.completedAt && (
                            <span className="dl-item-ts">{fmtDate(item.completedAt)}</span>
                          )}
                          {item.publishedUrl && (
                            <a href={item.publishedUrl} target="_blank" rel="noopener noreferrer" className="dl-item-url-btn" onClick={(e) => e.stopPropagation()}>
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                              View
                            </a>
                          )}
                          {!readOnly && (
                            <button className="dl-item-undo-btn" onClick={(e) => { e.stopPropagation(); toggleChip(i); }}>Undo</button>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="dl-item-status-badge pending">Pending</span>
                          {!readOnly && (
                            <button
                              className="dl-mark-complete-btn"
                              onClick={(e) => { e.stopPropagation(); setCompletionTarget({ item, index: i }); }}
                            >
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                              Mark Complete
                            </button>
                          )}
                        </>
                      )}
                      {!readOnly && (
                        <button
                          className="dl-item-remove-btn"
                          onClick={(e) => { e.stopPropagation(); removeChip(i); }}
                          aria-label="Remove deliverable"
                        >×</button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Ghost add input */}
              {!readOnly && (
                <div className="dl-chip-ghost-wrap" style={{ marginTop: 6 }}>
                  <input
                    ref={newDelRef}
                    className="dl-chip-ghost-input"
                    placeholder="+ Add deliverable…"
                    value={newDel}
                    onChange={(e) => setNewDel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addDeliverable();
                      if (e.key === "Escape") setNewDel("");
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Payment pipeline */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">
              Payment
              <span className="dl-modal-section-hint">Tap to advance</span>
            </div>
            <div className="dl-payment" style={{ gap: 4 }}>
              {PAYMENT_STEPS.map((step, i) => (
                <div key={step} className="dl-payment-step">
                  <button
                    className="dl-modal-payment-btn"
                    style={i < local.paymentStep ? { background: "#22c55e", borderColor: "#22c55e" } : {}}
                    onClick={() => togglePaymentStep(i)}
                    title={`Toggle: ${step}`}
                  >
                    {i < local.paymentStep && (
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>
                  <span className="dl-payment-label" data-active={i < local.paymentStep}>{step}</span>
                  {i < PAYMENT_STEPS.length - 1 && (
                    <div className="dl-payment-line" data-active={i + 1 <= local.paymentStep} />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Go-live date */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">Go-live date</div>
            <div className="dl-golive-input-row">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.45, flexShrink: 0 }}>
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <input
                type="date"
                className="dl-golive-date-input"
                value={local.goLiveDate ?? ""}
                onChange={(e) => setLocal((prev) => ({ ...prev, goLiveDate: e.target.value || undefined }))}
              />
              {local.goLiveDate && (
                <button
                  className="dl-golive-clear-btn"
                  onClick={() => setLocal((prev) => ({ ...prev, goLiveDate: undefined }))}
                  title="Clear date"
                >×</button>
              )}
            </div>
          </div>

          {/* Notes (editable) */}
          <div className="dl-modal-section">
            <div className="dl-modal-section-title">Notes</div>
            <textarea
              className="dl-modal-notes-input"
              placeholder="Add notes…"
              value={local.note}
              onChange={(e) => setLocal((prev) => ({ ...prev, note: e.target.value }))}
              rows={2}
            />
          </div>

          {/* Meta */}
          {local.invoiceNumber && (
            <div className="dl-meta">
              <span className="dl-meta-item">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
                </svg>
                {local.invoiceNumber}
              </span>
            </div>
          )}

          {/* Activity log */}
          {(local.activityLog?.length ?? 0) > 0 && (
            <div className="dl-modal-section">
              <div className="dl-modal-section-title">Activity</div>
              <div className="dl-activity-feed">
                {[...(local.activityLog ?? [])].reverse().slice(0, 8).map((entry, i) => (
                  <div key={i} className="dl-activity-entry">
                    <span className={`dl-activity-dot ${entry.type}`} />
                    <span className="dl-activity-msg">{entry.message}</span>
                    <span className="dl-activity-time">{fmtDate(entry.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sheet sync setup hint */}
          {sheetState === "setup" && (
            <div className="dl-modal-setup-hint">
              <strong>Apps Script not configured.</strong> Add <code>APPS_SCRIPT_URL</code> to your Vercel env vars to enable sheet sync.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="dl-modal-footer">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button className="kanban-btn-secondary" onClick={onClose}>Cancel</button>
            {hiddenFromApp && onUnhide && (
              <button className="kanban-btn-secondary" onClick={async () => { await onUnhide(); onClose(); }}>
                Unhide card
              </button>
            )}
            {onDelete && !hiddenFromApp && (
              <button
                className="dl-delete-card-btn"
                onClick={async () => {
                  const msg = isSheetRow
                    ? "Hide this card from the app for everyone? The sheet isn't changed, and you can restore it with “Show hidden”."
                    : "Delete this card? This can't be undone.";
                  if (!confirm(msg)) return;
                  await onDelete();
                }}
                title={isSheetRow ? "Hide this card (sheet is not changed)" : "Delete this card"}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14H6L5 6" />
                  <path d="M10 11v6M14 11v6" />
                  <path d="M9 6V4h6v2" />
                </svg>
                {isSheetRow ? "Hide card" : "Delete card"}
              </button>
            )}
          </div>

          {!readOnly && (
            <div className="dl-footer-actions">
              {/* Save to Local — persists for all web app users */}
              <button
                className={`dl-save-local-btn ${saveState}`}
                onClick={handleSaveLocal}
                disabled={saveState === "saving"}
                title="Save changes for all web app users"
              >
                {saveState === "saving" && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: "dl-spin 0.8s linear infinite" }}>
                    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                  </svg>
                )}
                {saveState === "ok" && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
                {saveState === "idle"   && "Save to Local"}
                {saveState === "saving" && "Saving…"}
                {saveState === "ok"     && "Saved ✓"}
                {saveState === "error"  && "Save failed"}
              </button>

              {/* Sync to Sheet — pushes to Google Sheets */}
              <button
                className={`dl-sync-sheet-btn ${sheetState}`}
                onClick={handleSyncToSheet}
                disabled={sheetState === "syncing"}
                title="Push changes to Google Sheet"
              >
                {sheetState === "syncing" && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: "dl-spin 0.8s linear infinite" }}>
                    <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                )}
                {sheetState === "ok" && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
                {sheetState === "idle"    && "Sync to Sheet"}
                {sheetState === "syncing" && "Syncing…"}
                {sheetState === "ok"      && "Synced ✓"}
                {sheetState === "error"   && "Sync failed"}
                {sheetState === "setup"   && "Setup needed"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Per-deliverable completion flow */}
      {completionTarget && (
        <CompletionFlowModal
          item={completionTarget.item}
          row={local}
          onConfirm={handleCompletionConfirm}
          onClose={() => setCompletionTarget(null)}
        />
      )}
    </div>
  );
}

// ── Completion Flow Modal ─────────────────────────────────────────────────────
function CompletionFlowModal({
  item, row, onConfirm, onClose,
}: {
  item: DeliverableItem;
  row: DeliverableRow;
  onConfirm: (url: string) => void;
  onClose: () => void;
}) {
  const isVideoType = /reel|video|short|yt\b/i.test(item.label);
  const [step, setStep]   = useState<"url" | "email">(isVideoType ? "url" : "email");
  const [url,  setUrl]    = useState(item.publishedUrl ?? "");
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  const type   = inferType(item.label);

  useEffect(() => {
    if (isVideoType) urlRef.current?.focus();
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, isVideoType]);

  // Non-video types: auto-generate the email immediately on mount
  useEffect(() => {
    if (isVideoType) return;
    const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const generated = generateEmailText({
      brand: row.brand,
      deliverableName: item.label,
      deliverableType: type,
      currentDate: today,
      liveUrl: "",
      creatorName: row.pocName,
      agencyName: row.pocCompany,
      allDeliverables: row.deliverables.map((d) => ({
        label: d.label,
        status: d.id === item.id ? "Completed" : d.status,
      })),
    });
    setEmail(generated);
    navigator.clipboard.writeText(generated).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleGenerate() {
    const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const generated = generateEmailText({
      brand: row.brand,
      deliverableName: item.label,
      deliverableType: type,
      currentDate: today,
      liveUrl: url.trim(),
      creatorName: row.pocName,
      agencyName: row.pocCompany,
      allDeliverables: row.deliverables.map((d) => ({
        label: d.label,
        status: d.id === item.id ? "Completed" : d.status,
      })),
    });
    setEmail(generated);
    navigator.clipboard.writeText(generated).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    setStep("email");
  }

  function handleCopy() {
    navigator.clipboard.writeText(email).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  }

  function handleGmail() {
    const subj = encodeURIComponent(`${row.brand} ${item.label} posted`);
    const body = encodeURIComponent(email);
    const to   = "";
    window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subj}&body=${body}`, "_blank");
  }

  function handleOutlook() {
    const subj = encodeURIComponent(`${row.brand} ${item.label} posted`);
    const body = encodeURIComponent(email);
    window.open(`https://outlook.live.com/mail/0/deeplink/compose?subject=${subj}&body=${body}`, "_blank");
  }

  return (
    <div className="modal-overlay dl-completion-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dl-completion-modal">

        {/* Header */}
        <div className="dl-completion-header">
          <div className="dl-completion-header-left">
            <span className="dl-completion-check-icon">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <div>
              <p className="dl-completion-title">Deliverable marked complete</p>
              <p className="dl-completion-subtitle">{item.label}</p>
            </div>
          </div>
          <button className="kanban-icon-btn" onClick={onClose} aria-label="Close">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="dl-completion-body">
          {step === "url" ? (
            <>
              <label className="dl-completion-label">
                Paste live URL
                <span className="dl-completion-optional"> (optional)</span>
              </label>
              <input
                ref={urlRef}
                className="dl-completion-url-input"
                type="url"
                placeholder="https://instagram.com/reel/…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleGenerate(); }}
              />
              <div className="dl-completion-actions">
                <button className="kanban-btn-secondary" onClick={onClose}>Cancel</button>
                <button className="dl-generate-email-btn" onClick={handleGenerate}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                    <polyline points="22,6 12,13 2,6"/>
                  </svg>
                  Generate Email
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="dl-email-preview-wrap">
                <div className="dl-email-preview-toolbar">
                  <span className="dl-email-preview-label">
                    {copied ? "✓ Auto-copied to clipboard" : "Draft email"}
                  </span>
                  <button className="dl-email-edit-btn" onClick={() => setStep("url")}>← Edit URL</button>
                </div>
                <pre className="dl-email-preview">{email}</pre>
              </div>

              <div className="dl-completion-actions dl-email-actions">
                <button className={`dl-copy-email-btn${copied ? " ok" : ""}`} onClick={handleCopy}>
                  {copied ? (
                    <><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Copied!</>
                  ) : (
                    <><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy Email</>
                  )}
                </button>
                <button className="dl-gmail-btn" onClick={handleGmail}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                    <polyline points="22,6 12,13 2,6"/>
                  </svg>
                  Open in Gmail
                </button>
                <button className="dl-outlook-btn" onClick={handleOutlook}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>
                  </svg>
                  Outlook
                </button>
                <button className="dl-confirm-complete-btn" onClick={() => onConfirm(url.trim())}>
                  Confirm &amp; Save
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Card ──────────────────────────────────────────────────────────────────────
const PAYMENT_LABELS = ["Not started", "Email sent", "50% received", "Paid"] as const;

function IconUser() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
    </svg>
  );
}
function IconCalendar() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}
function IconCheck({ size = 10, stroke = 3.2 }: { size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function DeliverableCard({
  row,
  search,
  modified,
  isLocal = false,
  onClick,
}: {
  row: DeliverableRow;
  search: string;
  modified: boolean;
  isLocal?: boolean;
  onClick: () => void;
}) {
  const status = STATUS_CONFIG[row.overallStatus];
  const lsKey = `dl-adv-rcvd-${row.id}`;
  const completedKey = `dl-completed-${row.id}`;
  const [advRcvd, setAdvRcvd] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const v = localStorage.getItem(lsKey);
    return v === "true";
  });
  const [completed, setCompleted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(completedKey) === "true";
  });

  function toggleAdv(e: React.MouseEvent) {
    e.stopPropagation();
    setAdvRcvd((prev) => {
      const next = !prev;
      localStorage.setItem(lsKey, String(next));
      return next;
    });
  }

  function toggleCompleted(e: React.MouseEvent) {
    e.stopPropagation();
    setCompleted((prev) => {
      const next = !prev;
      localStorage.setItem(completedKey, String(next));
      return next;
    });
  }

  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [menuOpen]);

  const isTbts = mentionsTbts(row);
  const hasCollab = mentionsCollab(row);
  const total = row.deliverables.length;
  const doneCount = row.deliverables.filter((d) => d.status === "Completed").length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  return (
    <article
      className="dl2-card"
      data-status={row.overallStatus}
      data-completed={completed}
      data-tbts={isTbts || undefined}
      data-collab={hasCollab || undefined}
      data-campaign={row.campaignStatus}
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`${row.pnNo.toUpperCase()} ${row.brand}, ${status.label}`}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); }
      }}
    >
      {/* A. Top row */}
      <header className="dl2-card-top">
        <div className="dl2-id">
          <span className="dl2-pn"><Highlight text={row.pnNo.toUpperCase()} query={search} /></span>
          {row.campaignStatus && (
            <span className="dl2-campaign" data-state={row.campaignStatus}>
              {row.campaignStatus === "open" ? "Open" : "Closed"}
            </span>
          )}
        </div>
        <div className="dl2-flags">
          {isLocal && <span className="dl2-flag" title="Locally created card">Local</span>}
          {modified && !isLocal && <span className="dl2-modified" title="Edited in app" aria-label="Edited in app" />}
          <span className="dl2-status" data-status={row.overallStatus} title={status.label}>
            <span className="dl2-dot" />{row.overallStatus === "awaiting-payment" ? "Awaiting" : status.label}
          </span>
          <div className="dl2-menu" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <button type="button" className="dl2-menu-btn" aria-label={`Actions for ${row.pnNo.toUpperCase()}`} aria-haspopup="menu" aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
              </svg>
            </button>
            {menuOpen && (
              <div className="dl2-menu-list" role="menu" onMouseLeave={() => setMenuOpen(false)}>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onClick(); }}>Open details</button>
                <button type="button" role="menuitem" onClick={() => {
                  navigator.clipboard?.writeText(row.pnNo.toUpperCase()).catch(() => {});
                  setMenuOpen(false);
                }}>Copy PN number</button>
                <button type="button" role="menuitem" onClick={(e) => { setMenuOpen(false); toggleAdv(e); }}>
                  {advRcvd ? "Unmark advance received" : "Mark advance received"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* B. Campaign identity */}
      <div className="dl2-identity">
        <div className="dl2-title-line">
          <h3 className="dl2-title"><Highlight text={row.brand} query={search} /></h3>
          {(isTbts || hasCollab) && (
            <span className="dl2-title-tags">
              {isTbts && <Tag label="TBTS" kind="tbts" />}
              {hasCollab && <Tag label="COLLAB" kind="collab" />}
            </span>
          )}
        </div>
        {total > 0 && (
          <ul className="dl2-items">
            {row.deliverables.map((item, i) => {
              const done = item.status === "Completed";
              const isCollab = /collab/i.test(item.label);
              return (
                <li key={i} className="dl2-item" title={item.label} data-done={done} data-collab={isCollab || undefined}>
                  <span className="dl2-item-dot" aria-hidden="true">{done && <IconCheck size={8} stroke={3.6} />}</span>
                  <span className="dl2-item-label"><Highlight text={item.label} query={search} /></span>
                  <span className="sr-only">{done ? " (completed)" : " (pending)"}</span>
                </li>
              );
            })}
            {total > 3 && (
              <li className="dl2-more" aria-hidden="true">+{total - 3} more</li>
            )}
          </ul>
        )}
      </div>

      {/* C. Campaign details */}
      {(row.pocName || row.pocCompany) && (
        <div className="dl2-detail">
          <IconUser />
          {row.pocName && <span className="dl2-detail-strong"><Highlight text={row.pocName} query={search} /></span>}
          {row.pocCompany && <span className="dl2-detail-muted"><Highlight text={row.pocCompany} query={search} /></span>}
        </div>
      )}

      {/* D + E. Payment pipeline and advance share one row */}
      <div className="dl2-payrow">
      <ol className="dl2-steps" aria-label={`Payment: ${PAYMENT_LABELS[row.paymentStep]}`}>
        {PAYMENT_STEPS.map((step, i) => {
          const active = i < row.paymentStep;
          return (
            <li key={step} className="dl2-step" data-active={active}>
              <span className="dl2-step-dot" aria-hidden="true">
                {active ? <IconCheck size={9} stroke={3.6} /> : i === 0 ? (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" />
                  </svg>
                ) : null}
              </span>
              <span className="dl2-step-label">{step}</span>
              <span className="sr-only">{active ? " done" : " not done"}</span>
            </li>
          );
        })}
      </ol>

      {/* Advance received — independent of payment pipeline */}
      <button
        type="button"
        className="dl2-check"
        data-checked={advRcvd}
        aria-pressed={advRcvd}
        onClick={toggleAdv}
        title={advRcvd ? "Advance received" : "Mark advance as received"}
      >
        <span className="dl2-check-box" aria-hidden="true">{advRcvd && <IconCheck size={9} stroke={3.6} />}</span>
        <span className="dl2-check-label">{advRcvd ? "Advance" : <span className="sr-only">Advance received</span>}</span>
      </button>
      </div>

      {(row.goLiveDate || row.invoiceNumber || row.note || total > 1) && (
        <div className="dl2-metas">
          {row.goLiveDate && (
            <span className="dl2-golive">
              <IconCalendar />
              Go live <strong>{new Date(row.goLiveDate + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</strong>
            </span>
          )}
          {total > 1 && (
            <span className="dl2-meta" title="Production progress">
              <span className="dl2-progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
              {doneCount}/{total} done
            </span>
          )}
          {row.invoiceNumber && (
            <span className="dl2-meta dl2-mono" title="Invoice number">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
              </svg>
              {row.invoiceNumber}
            </span>
          )}
          {row.note && <p className="dl2-note" title={row.note}><Highlight text={row.note} query={search} /></p>}
        </div>
      )}

      {/* F. Primary action */}
      <button
        type="button"
        className="dl2-complete"
        data-completed={completed}
        aria-pressed={completed}
        onClick={toggleCompleted}
      >
        <span className="dl2-complete-icon" aria-hidden="true">
          {completed ? <IconCheck size={12} stroke={2.8} /> : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
            </svg>
          )}
        </span>
        <span>{completed ? "Deliverable Completed" : "Mark as Completed"}</span>
        {completed && <span className="dl2-undo">Undo</span>}
      </button>
    </article>
  );
}

// ── Filter tabs ───────────────────────────────────────────────────────────────
type FilterTab = "all" | "pending" | "in-progress" | "awaiting-payment" | "done";
const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "in-progress", label: "In Progress" },
  { key: "awaiting-payment", label: "Awaiting" },
  { key: "done", label: "Done" },
];

type SortKey = "default" | "golive" | "brand" | "status" | "payment";
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "default", label: "Latest (sheet order)" },
  { key: "golive",  label: "Go-live (upcoming first)" },
  { key: "brand",   label: "Brand A–Z" },
  { key: "status",  label: "Production status" },
  { key: "payment", label: "Payment status" },
];
const TYPE_LABELS: Record<string, string> = {
  reel: "Reel", story: "Story", youtube: "YouTube / video", post: "Post", podcast: "Podcast", general: "Other",
};

// ── Main view ─────────────────────────────────────────────────────────────────
export function DeliverablesView() {
  const permission = usePermission("deliverables");
  const canEdit = permission === "edit";
  const searchParams = useSearchParams();
  const [data, setData] = useState<DeliverableRow[]>([]);
  const [overrides, setOverrides] = useState<Record<string, DeliverableRow>>({});
  const [localRows, setLocalRows] = useState<DeliverableRow[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [month, setMonth] = useState("all");
  const [talent, setTalent] = useState("all");
  const [agencyFilter, setAgencyFilter] = useState("");
  const [collabOnly, setCollabOnly] = useState(false);
  const [campaignFilter, setCampaignFilter] = useState<"open" | "closed" | null>(null);
  const [brandFilter, setBrandFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortKey>("default");
  const [moreOpen, setMoreOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    if (typeof window === "undefined") return "grid";
    try { return localStorage.getItem("dl-view-mode") === "list" ? "list" : "grid"; } catch { return "grid"; }
  });
  const [cols, setCols] = useState<3 | 4 | 5 | 6>(() => {
    if (typeof window === "undefined") return 4;
    try { const n = Number(localStorage.getItem("dl-cols")); return n === 3 || n === 5 || n === 6 ? n : 4; } catch { return 4; }
  });
  const moreRef = useRef<HTMLDivElement>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Deep-link from Go Live dashboard cards: /deliverables?open=<id>
  useEffect(() => {
    const openId = searchParams.get("open");
    if (openId) setSelectedId(openId);
  }, [searchParams]);
  const [copyState, setCopyState] = useState<"idle" | "ok">("idle");
  const searchRef = useRef<HTMLInputElement>(null);
  const prevDataRef = useRef<string>("");

  // Merge overrides + localRows into data for display.
  // goLiveDate always comes from the sheet — overrides never store it.
  const displayData = useMemo(() => {
    const mergeLocalRow = (row: DeliverableRow): DeliverableRow => {
      const ov = overrides[row.id];
      if (!ov) return row;
      return { ...ov, goLiveDate: row.goLiveDate ?? ov.goLiveDate };
    };
    const sheetRows = data.map((row) => mergeSheetRow(row, overrides[row.id]));
    const localWithOverrides = localRows.map(mergeLocalRow);
    const all = [...localWithOverrides, ...sheetRows];
    return showHidden ? all : all.filter((r) => !hiddenIds.includes(r.id));
  }, [data, overrides, localRows, hiddenIds, showHidden]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true); else setSyncing(true);
    setError(null);
    try {
      const [sheetRes, overridesEnv, localRowsEnv, hiddenEnv] = await Promise.all([
        fetch("/api/deliverables", { cache: "no-store" }),
        fetch("/api/sync/deliverable-overrides", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null),
        fetch("/api/sync/deliverable-local-rows", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null),
        fetch("/api/sync/deliverable-hidden", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null),
      ]);
      const json = await sheetRes.json();

      if (!sheetRes.ok) {
        if (json.error === "sheet_private") {
          setError("sheet_private");
        } else {
          throw new Error(json.error ?? "Failed");
        }
        return;
      }

      const next: DeliverableRow[] = json.deliverables ?? [];
      const nextStr = JSON.stringify(next);
      if (silent && nextStr !== prevDataRef.current) {
        setLiveIndicator(true);
        setTimeout(() => setLiveIndicator(false), 2000);
      }
      prevDataRef.current = nextStr;
      setData(next);

      // Overlay server-side overrides so all users see the same saved state.
      if (overridesEnv?.data && typeof overridesEnv.data === "object") {
        setOverrides(overridesEnv.data as Record<string, DeliverableRow>);
      }

      // Load locally-created rows
      if (Array.isArray(hiddenEnv?.data)) setHiddenIds(hiddenEnv.data as string[]);
      if (Array.isArray(localRowsEnv?.data)) {
        setLocalRows(localRowsEnv.data as DeliverableRow[]);
      }

      setLastFetched(new Date());
    } catch {
      if (!silent) setError("Could not load deliverables.");
    } finally {
      setLoading(false); setSyncing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => load(true), POLL_INTERVAL);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "f") {
        e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select();
      }
      if (e.key === "Escape" && document.activeElement === searchRef.current) {
        setSearch(""); searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const months = useMemo(() => {
    const seen = new Set<string>();
    displayData.forEach((d) => { if (d.month) seen.add(d.month); });
    return ["all", ...Array.from(seen)];
  }, [displayData]);

  const talents = useMemo(() => {
    const seen = new Set<string>();
    displayData.forEach((d) => { if (d.pocName) seen.add(d.pocName); });
    return ["all", ...Array.from(seen).sort()];
  }, [displayData]);

  const campaignCounts = useMemo(() => {
    const c = { open: 0, closed: 0 };
    displayData.forEach((d) => { if (d.campaignStatus) c[d.campaignStatus]++; });
    return c;
  }, [displayData]);

  const collabCount = useMemo(() =>
    displayData.filter(mentionsCollab).length,
    [displayData]
  );

  // Count how many cards match each hardcoded agency chip
  const agencyCounts = useMemo(() => {
    const c: Record<string, number> = {};
    AGENCY_CHIPS.forEach((a) => { c[a] = displayData.filter((r) => matchesAgency(r, a)).length; });
    return c;
  }, [displayData]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return displayData.filter((row) => {
      if (filter !== "all" && row.overallStatus !== filter) return false;
      if (month !== "all" && row.month !== month) return false;
      if (talent !== "all" && row.pocName !== talent) return false;
      if (agencyFilter && !matchesAgency(row, agencyFilter)) return false;
      if (collabOnly && !mentionsCollab(row)) return false;
      if (campaignFilter && row.campaignStatus !== campaignFilter) return false;
      if (brandFilter !== "all" && row.brand !== brandFilter) return false;
      if (paymentFilter !== "all" && String(row.paymentStep) !== paymentFilter) return false;
      if (typeFilter !== "all" && !row.deliverables.some((d) => inferType(d.label) === typeFilter)) return false;
      if (q) return (
        row.brand.toLowerCase().includes(q) ||
        row.pnNo.toLowerCase().includes(q) ||
        row.poc.toLowerCase().includes(q) ||
        row.deliverables.some((d) => d.label.toLowerCase().includes(q)) ||
        row.note.toLowerCase().includes(q)
      );
      return true;
    });
  }, [displayData, filter, month, talent, agencyFilter, collabOnly, campaignFilter, brandFilter, paymentFilter, typeFilter, search]);

  const sorted = useMemo(() => {
    if (sortBy === "default") return filtered;
    const arr = [...filtered];
    const statusOrder: Record<DeliverableRow["overallStatus"], number> = { pending: 0, "in-progress": 1, "awaiting-payment": 2, done: 3 };
    if (sortBy === "golive") {
      // Upcoming go-lives first (soonest on top), then past ones (most recent first), then undated.
      const today = new Date().toISOString().slice(0, 10);
      const rank = (d?: string) => (!d ? 2 : d >= today ? 0 : 1);
      arr.sort((x, y) => {
        const rx = rank(x.goLiveDate), ry = rank(y.goLiveDate);
        if (rx !== ry) return rx - ry;
        if (rx === 0) return x.goLiveDate!.localeCompare(y.goLiveDate!);
        if (rx === 1) return y.goLiveDate!.localeCompare(x.goLiveDate!);
        return 0;
      });
    } else if (sortBy === "brand") {
      arr.sort((x, y) => x.brand.localeCompare(y.brand, undefined, { sensitivity: "base" }));
    } else if (sortBy === "status") {
      arr.sort((x, y) => statusOrder[x.overallStatus] - statusOrder[y.overallStatus]);
    } else if (sortBy === "payment") {
      arr.sort((x, y) => x.paymentStep - y.paymentStep);
    }
    return arr;
  }, [filtered, sortBy]);

  const brands = useMemo(() => {
    const seen = new Set<string>();
    displayData.forEach((d) => { if (d.brand.trim()) seen.add(d.brand.trim()); });
    return Array.from(seen).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [displayData]);

  const types = useMemo(() => {
    const seen = new Set<string>();
    displayData.forEach((d) => d.deliverables.forEach((it) => seen.add(inferType(it.label))));
    return Object.keys(TYPE_LABELS).filter((t) => seen.has(t));
  }, [displayData]);

  const moreCount = (typeFilter !== "all" ? 1 : 0) + (campaignFilter ? 1 : 0) + (collabOnly ? 1 : 0) + (showHidden ? 1 : 0);

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (filter !== "all") chips.push({ key: "status", label: STATUS_CONFIG[filter].label, clear: () => setFilter("all") });
    if (campaignFilter) chips.push({ key: "campaign", label: campaignFilter === "open" ? "Open" : "Closed", clear: () => setCampaignFilter(null) });
    if (collabOnly) chips.push({ key: "collab", label: "Collab", clear: () => setCollabOnly(false) });
    if (brandFilter !== "all") chips.push({ key: "brand", label: `Brand: ${brandFilter}`, clear: () => setBrandFilter("all") });
    if (talent !== "all") chips.push({ key: "creator", label: `Creator: ${talent}`, clear: () => setTalent("all") });
    if (month !== "all") chips.push({ key: "month", label: month, clear: () => setMonth("all") });
    if (paymentFilter !== "all") chips.push({ key: "payment", label: PAYMENT_LABELS[Number(paymentFilter)], clear: () => setPaymentFilter("all") });
    if (typeFilter !== "all") chips.push({ key: "type", label: TYPE_LABELS[typeFilter] ?? typeFilter, clear: () => setTypeFilter("all") });
    if (search.trim()) chips.push({ key: "search", label: `“${search.trim()}”`, clear: () => setSearch("") });
    if (showHidden) chips.push({ key: "hidden", label: "Showing hidden", clear: () => setShowHidden(false) });
    return chips;
  }, [filter, campaignFilter, collabOnly, brandFilter, talent, month, paymentFilter, typeFilter, search, showHidden]);

  function clearAllFilters() {
    setFilter("all"); setCampaignFilter(null); setCollabOnly(false); setBrandFilter("all"); setTalent("all");
    setMonth("all"); setPaymentFilter("all"); setTypeFilter("all"); setAgencyFilter(""); setSearch(""); setShowHidden(false);
  }

  useEffect(() => {
    try { localStorage.setItem("dl-view-mode", viewMode); } catch { /* storage unavailable */ }
  }, [viewMode]);

  useEffect(() => {
    try { localStorage.setItem("dl-cols", String(cols)); } catch { /* storage unavailable */ }
  }, [cols]);

  // Close the More filters popover on outside click / Escape
  useEffect(() => {
    if (!moreOpen) return;
    function onDown(e: MouseEvent) { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false); }
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setMoreOpen(false); }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [moreOpen]);

  function copyPaymentSummary() {
    const rows = filtered.filter((r) => r.overallStatus === "awaiting-payment");
    if (!rows.length) return;
    const lines = rows.map((r) => {
      const dlList = r.deliverables.map((d) => `  • ${d.label}`).join("\n");
      return `${r.pnNo.toUpperCase()} — ${r.brand}\n${dlList}${r.pocName ? `\n  Contact: ${r.pocName}` : ""}`;
    });
    const text = `Awaiting Payment (${rows.length})\n${"─".repeat(40)}\n${lines.join("\n\n")}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopyState("ok");
      setTimeout(() => setCopyState("idle"), 2000);
    });
  }

  const counts = useMemo(() => {
    const c = { pending: 0, "in-progress": 0, "awaiting-payment": 0, done: 0 };
    displayData.forEach((d) => { c[d.overallStatus]++; });
    return c;
  }, [displayData]);

  const selectedRow = selectedId ? (displayData.find((r) => r.id === selectedId) ?? null) : null;

  async function handleSave(updated: DeliverableRow) {
    // Never store goLiveDate in overrides — it belongs to the sheet only.
    // This prevents stale override dates from blocking sheet updates.
    const { goLiveDate: _strip, ...overrideSafe } = updated;
    const toStore = overrideSafe as DeliverableRow;
    const next = (prev: Record<string, DeliverableRow>) => ({ ...prev, [updated.id]: toStore });
    setOverrides(next);
    // Persist to Redis so all web app users see the updated state
    const currentOverrides = { ...overrides, [updated.id]: toStore };
    const res = await fetch("/api/sync/deliverable-overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(currentOverrides),
    });
    if (!res.ok) throw new Error(`Save failed: ${res.status}`);
  }

  async function handleCreate(row: DeliverableRow) {
    const next = [row, ...localRows];
    setLocalRows(next);
    await fetch("/api/sync/deliverable-local-rows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
  }

  // Sheet rows can't be deleted (sheet is the source of truth), so they're hidden
  // for everyone via a shared id list and can be restored from "Show hidden".
  async function setHidden(id: string, hide: boolean) {
    const env = await fetch("/api/sync/deliverable-hidden", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null);
    const current: string[] = Array.isArray(env?.data) ? env.data : hiddenIds;
    const next = hide ? Array.from(new Set([...current, id])) : current.filter((x) => x !== id);
    setHiddenIds(next);
    if (hide) setSelectedId(null);
    await fetch("/api/sync/deliverable-hidden", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
  }

  async function handleDelete(id: string) {
    const next = localRows.filter((r) => r.id !== id);
    setLocalRows(next);
    setSelectedId(null);
    await fetch("/api/sync/deliverable-local-rows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
  }

  return (
    <div className="dl-page dl-v2" style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>

      {/* Page header */}
      <header className="dl2-header">
        <div className="dl2-header-left">
          <div className="dl2-title-row">
            <h2 className="dl2-heading">Deliverables</h2>
            <span className={`dl2-live ${liveIndicator ? "flash" : ""}`} title="Auto-syncs every 30 seconds">
              <span className="dl2-live-dot" />Live
            </span>
          </div>
          <p className="dl2-sub">
            {loading ? "Syncing from Google Sheets…" : (
              <>
                <span><strong>{filtered.length}</strong> of {displayData.length} deliverables</span>
                {lastFetched && <span className="dl2-sub-sep">Synced {lastFetched.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
              </>
            )}
          </p>
        </div>
        <div className="dl2-header-right">
          {!loading && hiddenIds.length > 0 && (
            <button type="button" className="dl2-btn dl2-btn-ghost" onClick={() => setShowHidden((v) => !v)} aria-pressed={showHidden}>
              {showHidden ? "Hide hidden" : `Show hidden (${hiddenIds.length})`}
            </button>
          )}
          <button type="button" className="dl2-btn" onClick={() => load(false)} disabled={loading || syncing}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
              className={(loading || syncing) ? "dl2-spin" : undefined} aria-hidden="true">
              <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            {syncing ? "Syncing…" : "Sync"}
          </button>
          {canEdit && (
            <button type="button" className="dl2-btn dl2-btn-primary" onClick={() => setShowCreate(true)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              New deliverable
            </button>
          )}
        </div>
      </header>

      {/* Overview statistics — each one toggles its existing filter */}
      {!loading && displayData.length > 0 && (
        <div className="dl2-stats" role="group" aria-label="Filter by status">
          {(Object.entries(STATUS_CONFIG) as [keyof typeof STATUS_CONFIG, typeof STATUS_CONFIG[keyof typeof STATUS_CONFIG]][]).map(([key, cfg]) => (
            <button key={key} type="button"
              className="dl2-stat"
              data-status={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(filter === key ? "all" : key as FilterTab)}
            >
              <span className="dl2-stat-label"><span className="dl2-dot" />{cfg.label}</span>
              <span className="dl2-stat-count">{counts[key]}</span>
            </button>
          ))}
          {(["open", "closed"] as const).map((k) => (
            <button key={k} type="button"
              className="dl2-stat"
              data-state={k}
              aria-pressed={campaignFilter === k}
              onClick={() => setCampaignFilter(campaignFilter === k ? null : k)}
            >
              <span className="dl2-stat-label"><span className="dl2-dot" />{k === "open" ? "Open" : "Closed"}</span>
              <span className="dl2-stat-count">{campaignCounts[k]}</span>
            </button>
          ))}
          {collabCount > 0 && (
            <button type="button"
              className="dl2-stat"
              data-kind="collab"
              aria-pressed={collabOnly}
              onClick={() => setCollabOnly((v) => !v)}
            >
              <span className="dl2-stat-label"><span className="dl2-dot" />Collab</span>
              <span className="dl2-stat-count">{collabCount}</span>
            </button>
          )}
        </div>
      )}

      {/* Unified toolbar */}
      <div className="dl2-toolbar">
        <div className="dl2-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input ref={searchRef} type="search" aria-label="Search deliverables" placeholder="Search by brand, POC, contact… (⌘F)"
            value={search} onChange={(e) => setSearch(e.target.value)} />
          {search && (
            <button type="button" className="dl2-search-clear" aria-label="Clear search" onClick={() => { setSearch(""); searchRef.current?.focus(); }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        <div className="dl2-controls">
          <label className="dl2-select">
            <span className="sr-only">Brand</span>
            <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="all">All brands</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          {talents.length > 2 && (
            <label className="dl2-select">
              <span className="sr-only">Creator</span>
              <select value={talent} onChange={(e) => setTalent(e.target.value)}>
                {talents.map((t) => <option key={t} value={t}>{t === "all" ? "All creators" : t}</option>)}
              </select>
            </label>
          )}
          {months.length > 2 && (
            <label className="dl2-select">
              <span className="sr-only">Month</span>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => <option key={m} value={m}>{m === "all" ? "All months" : m}</option>)}
              </select>
            </label>
          )}
          <label className="dl2-select">
            <span className="sr-only">Production status</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as FilterTab)}>
              {FILTER_TABS.map((t) => <option key={t.key} value={t.key}>{t.key === "all" ? "All statuses" : STATUS_CONFIG[t.key as keyof typeof STATUS_CONFIG].label}</option>)}
            </select>
          </label>
          <label className="dl2-select">
            <span className="sr-only">Payment status</span>
            <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
              <option value="all">All payment statuses</option>
              {PAYMENT_LABELS.map((l, i) => <option key={l} value={String(i)}>{l}</option>)}
            </select>
          </label>

          <div className="dl2-more" ref={moreRef}>
            <button type="button" className="dl2-btn" aria-expanded={moreOpen} aria-haspopup="dialog" onClick={() => setMoreOpen((v) => !v)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
              </svg>
              More filters
              {moreCount > 0 && <span className="dl2-badge">{moreCount}</span>}
            </button>
            {moreOpen && (
              <div className="dl2-popover" role="dialog" aria-label="More filters">
                <label className="dl2-field">
                  <span>Deliverable type</span>
                  <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                    <option value="all">All types</option>
                    {types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t] ?? t}</option>)}
                  </select>
                </label>
                <label className="dl2-field">
                  <span>Campaign</span>
                  <select value={campaignFilter ?? ""} onChange={(e) => setCampaignFilter((e.target.value || null) as "open" | "closed" | null)}>
                    <option value="">Open and closed</option>
                    <option value="open">Open ({campaignCounts.open})</option>
                    <option value="closed">Closed ({campaignCounts.closed})</option>
                  </select>
                </label>
                <label className="dl2-toggle">
                  <input type="checkbox" checked={collabOnly} onChange={(e) => setCollabOnly(e.target.checked)} />
                  <span>Collab only</span>
                </label>
                {hiddenIds.length > 0 && (
                  <label className="dl2-toggle">
                    <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
                    <span>Show hidden ({hiddenIds.length})</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {viewMode === "grid" && (
            <div className="dl2-view dl2-cols" role="group" aria-label="Cards per row">
              {([3, 4, 5, 6] as const).map((n) => (
                <button key={n} type="button" aria-label={`${n} cards per row`} title={`${n} per row`} aria-pressed={cols === n} onClick={() => setCols(n)}>{n}</button>
              ))}
            </div>
          )}

          <div className="dl2-view" role="group" aria-label="Layout">
            <button type="button" aria-label="Grid view" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            </button>
            <button type="button" aria-label="List view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <line x1="9" y1="6" x2="21" y2="6" /><line x1="9" y1="12" x2="21" y2="12" /><line x1="9" y1="18" x2="21" y2="18" />
                <circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Agency quick filters + active filters + sort */}
      <div className="dl2-filterbar">
        <div className="dl2-chips" aria-label="Agency and active filters">
          {!loading && AGENCY_CHIPS.map((agency) => {
            const on = agencyFilter === agency;
            return (
              <button key={agency} type="button" className="dl2-chip" data-active={on || undefined} aria-pressed={on}
                onClick={() => setAgencyFilter(on ? "" : agency)}>
                {agency}
                <span className="dl2-chip-count">{agencyCounts[agency] ?? 0}</span>
                {on && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                )}
              </button>
            );
          })}
          {activeChips.map((c) => (
            <button key={c.key} type="button" className="dl2-chip" data-active="true" onClick={c.clear} aria-label={`Remove filter ${c.label}`}>
              {c.label}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          ))}
          {(activeChips.length > 0 || agencyFilter) && (
            <button type="button" className="dl2-chip-clear" onClick={clearAllFilters}>Clear all</button>
          )}
        </div>
        <div className="dl2-filterbar-right">
          {filter === "awaiting-payment" && counts["awaiting-payment"] > 0 && (
            <button type="button" className="dl2-btn" data-ok={copyState === "ok" || undefined} onClick={copyPaymentSummary} title="Copy payment summary to clipboard">
              {copyState === "ok" ? (
                <><IconCheck size={13} stroke={3} />Copied</>
              ) : (
                <>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  Copy {counts["awaiting-payment"]} payment{counts["awaiting-payment"] !== 1 ? "s" : ""}
                </>
              )}
            </button>
          )}
          <label className="dl2-select dl2-sort">
            <span className="dl2-sort-prefix">Sort:</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} aria-label="Sort deliverables">
              {SORT_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {loading && <div className="dl-loading"><div className="dl-spinner" /><span>Syncing from Google Sheets…</span></div>}
      {error && !loading && (
        <div className="dl-error">
          {error === "sheet_private" ? (
            <>
              <div style={{ fontSize: 28, marginBottom: 8 }}>🔒</div>
              <p style={{ fontWeight: 600, marginBottom: 4 }}>Google Sheet is private</p>
              <p style={{ fontSize: 13, color: "var(--app-text-muted)", marginBottom: 16, lineHeight: 1.5 }}>
                Open the sheet → <strong>Share</strong> → change access to{" "}
                <strong>&ldquo;Anyone with the link&rdquo; → Viewer</strong>, then refresh below.
              </p>
              <a
                href={`https://docs.google.com/spreadsheets/d/1PImkkw3DEsbZ8Vaveqmc-nyPkP_xQhoAGfesPeE1_fY/edit#gid=1182035153`}
                target="_blank"
                rel="noopener noreferrer"
                className="kanban-btn-secondary"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", marginBottom: 10 }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                Open Google Sheet
              </a>
              <br />
              <button className="kanban-btn-primary" onClick={() => load()} style={{ marginTop: 6 }}>
                Retry
              </button>
            </>
          ) : (
            <>
              <p>{error}</p>
              <button className="kanban-btn-primary" onClick={() => load()}>Try again</button>
            </>
          )}
        </div>
      )}
      {!loading && !error && filtered.length === 0 && localRows.length === 0 && (
        <div className="dl-empty">
          <div className="dl-empty-icon">📋</div>
          <h3>No deliverables found</h3>
          <p>{activeChips.length > 0 || agencyFilter ? "Try adjusting or clearing your filters" : "No data in the sheet"}</p>
          {(activeChips.length > 0 || agencyFilter) && (
            <button type="button" className="dl2-btn" style={{ marginTop: 12 }} onClick={clearAllFilters}>Clear all filters</button>
          )}
          {canEdit && (
            <button className="kanban-btn-primary" style={{ marginTop: 12 }} onClick={() => setShowCreate(true)}>
              + Add your first card
            </button>
          )}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="dl2-grid" data-view={viewMode} data-cols={cols} style={{ "--dl-cols": cols } as CSSProperties}>
          {sorted.map((row) => (
            <DeliverableCard
              key={row.id}
              row={row}
              search={search}
              modified={!!overrides[row.id]}
              isLocal={row.id.startsWith("local-")}
              onClick={() => setSelectedId(row.id)}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <CreateDeliverableModal
          allRows={displayData}
          onClose={() => setShowCreate(false)}
          onCreate={handleCreate}
        />
      )}

      {selectedRow && (
        <DeliverableModal
          row={selectedRow}
          onClose={() => setSelectedId(null)}
          onSave={handleSave}
          onDelete={selectedRow.id.startsWith("local-") ? () => handleDelete(selectedRow.id) : canEdit ? () => setHidden(selectedRow.id, true) : undefined}
          hiddenFromApp={hiddenIds.includes(selectedRow.id)}
          onUnhide={() => setHidden(selectedRow.id, false)}
          readOnly={!canEdit}
        />
      )}
    </div>
  );
}
