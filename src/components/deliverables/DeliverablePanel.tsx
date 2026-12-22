"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import type { ActivityEntry, DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { computeOverallStatus } from "@/lib/deliverable-merge";
import { completionEmail, formatDay, dateStr, PAYMENT_LABEL, pendingLines } from "@/lib/deliverable-view";
import { deleteDeliverable, saveDeliverable, setDeliverableHidden, useDeliverables } from "@/lib/deliverables-client";
import { BrandMark, campaignFacts, CampaignState, PaymentLabel, Progress, Tags, WorkStatus } from "./CampaignParts";

const onDay = (iso: string) => formatDay(dateStr(0, new Date(iso)));

export function CopyButton({ text, label, className = "ui-btn" }: { text: string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "failed">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState("ok"); } catch { setState("failed"); }
    setTimeout(() => setState("idle"), 1800);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      <Icon name={state === "ok" ? "check" : "copy"} />
      {state === "ok" ? "Copied" : state === "failed" ? "Couldn't copy" : label}
    </button>
  );
}

function EmailDraft({ row, item }: { row: DeliverableRow; item: DeliverableItem }) {
  const { subject, body } = completionEmail(row, item, item.publishedUrl ?? "", item.completedAt ? new Date(item.completedAt) : undefined);
  const s = encodeURIComponent(subject), b = encodeURIComponent(body);
  return (
    <div className="dp-email">
      <pre>{body}</pre>
      <div className="ui-row">
        <CopyButton text={body} label="Copy email" />
        <a className="ui-btn" target="_blank" rel="noopener noreferrer" href={`https://mail.google.com/mail/?view=cm&fs=1&su=${s}&body=${b}`}>Open in Gmail</a>
        <a className="ui-btn" target="_blank" rel="noopener noreferrer" href={`https://outlook.live.com/mail/0/deeplink/compose?subject=${s}&body=${b}`}>Outlook</a>
      </div>
    </div>
  );
}

function Line({ row, item, busy, readOnly, lockedDone, startOpen, onComplete, onUndo, onRemove }: {
  row: DeliverableRow;
  item: DeliverableItem;
  busy: boolean;
  readOnly: boolean;
  /** The sheet itself says Completed, so it can't be undone here. */
  lockedDone: boolean;
  startOpen: boolean;
  onComplete: (url: string) => Promise<boolean>;
  onUndo: () => void;
  onRemove?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [url, setUrl] = useState(item.publishedUrl ?? "");
  const [email, setEmail] = useState(false);
  const done = item.status === "Completed";

  return (
    <li className="dp-line" data-done={done}>
      <div className="dp-line-top">
        <span className="dp-check" aria-hidden="true">{done && <Icon name="check" size={13} />}</span>
        <span className="dp-line-label">
          {item.label}
          {done && <small>Completed{item.completedAt ? ` ${onDay(item.completedAt)}` : ""}</small>}
        </span>
        {done && item.publishedUrl && (
          <a className="ui-btn ui-btn-quiet" href={item.publishedUrl} target="_blank" rel="noopener noreferrer"><Icon name="external" />View</a>
        )}
        {done && <button type="button" className="ui-btn ui-btn-quiet" aria-expanded={email} onClick={() => setEmail((v) => !v)}><Icon name="mail" />Email</button>}
        {done && !readOnly && !lockedDone && <button type="button" className="ui-btn ui-btn-quiet" disabled={busy} onClick={onUndo}>Undo</button>}
        {!done && !readOnly && !open && <button type="button" className="ui-btn" onClick={() => setOpen(true)}>Mark complete</button>}
        {onRemove && <button type="button" className="ui-icon-btn" disabled={busy} onClick={onRemove} aria-label={`Remove ${item.label}`}><Icon name="close" /></button>}
      </div>
      {!done && !readOnly && open && (
        <form className="dp-complete" onSubmit={async (e) => {
          e.preventDefault();
          if (await onComplete(url.trim())) { setOpen(false); setEmail(true); }
        }}>
          <label className="ui-field">
            <span>Live link <em>optional</em></span>
            <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://instagram.com/reel/…" autoFocus={!startOpen} />
          </label>
          <div className="ui-row">
            <button type="submit" className="ui-btn ui-btn-primary" disabled={busy}><Icon name="check" />{busy ? "Saving…" : "Mark complete"}</button>
            <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {done && email && <EmailDraft row={row} item={item} />}
    </li>
  );
}

/** Everything about one campaign. Each change saves as it is made. */
export function DeliverablePanel({ row, onClose, readOnly = false }: { row: DeliverableRow; onClose: () => void; readOnly?: boolean }) {
  const { data: session } = useSession();
  const { rows, hidden } = useDeliverables();
  const sheetRow = rows.find((r) => r.id === row.id);
  const isLocal = row.id.startsWith("local-");
  const isHidden = hidden.includes(row.id);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [newLine, setNewLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  // One line left: its link field is open from the start.
  const [soloAtOpen] = useState(() => pendingLines(row).length === 1);
  // Ticks made in the old card view lived on one device. Honour them until this card is saved.
  const [oldAdvance] = useState(() => { try { return localStorage.getItem(`dl-adv-rcvd-${row.id}`) === "true"; } catch { return false; } });
  const advance = row.advanceReceived ?? oldAdvance;

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true); setError("");
    try { await action(); return true; }
    catch { setError("That didn't save. Check your connection and try again."); return false; }
    finally { setBusy(false); }
  }

  function save(patch: Partial<DeliverableRow>) {
    const next = { ...row, ...patch };
    return run(() => saveDeliverable(row, { ...next, overallStatus: computeOverallStatus(next.deliverables, next.payment100) }));
  }

  const setLine = (index: number, patch: Partial<DeliverableItem>, activityLog = row.activityLog) =>
    save({ deliverables: row.deliverables.map((d, i) => (i === index ? { ...d, id: d.id ?? `${row.id}-del-${i}`, ...patch } : d)), activityLog });

  function complete(index: number, url: string) {
    const item = row.deliverables[index], now = new Date().toISOString();
    const entry = (type: ActivityEntry["type"], message: string): ActivityEntry =>
      ({ type, message, deliverableId: item.id ?? `${row.id}-del-${index}`, deliverableLabel: item.label, createdAt: now });
    return setLine(index, {
      status: "Completed", completedAt: now, emailDrafted: true,
      completedBy: session?.user?.email ?? session?.user?.name ?? "unknown",
      publishedUrl: url || item.publishedUrl,
    }, [
      ...(row.activityLog ?? []),
      entry("deliverable_completed", `${item.label} marked complete`),
      ...(url ? [entry("url_added", `Live link added for ${item.label}`)] : []),
      entry("email_generated", `Completion email drafted for ${item.label}`),
    ]);
  }

  function setPayment(step: number) {
    const paymentStep = (row.paymentStep === step ? step - 1 : step) as DeliverableRow["paymentStep"];
    void save({ paymentStep, emailSent: paymentStep >= 1, advance50: paymentStep >= 2, payment100: paymentStep >= 3 });
  }

  const noteChanged = noteDraft !== null && noteDraft !== row.note;
  const saveNote = async () => {
    if (!noteChanged) return true;
    const ok = await save({ note: noteDraft! });
    if (ok) setNoteDraft(null);
    return ok;
  };
  /** Closing saves a half-finished note first, and stays open if that fails. */
  const close = async () => { if (!busy && (await saveNote())) onClose(); };

  const { total, done, late } = campaignFacts(row);

  return (
    <Dialog
      kind="panel"
      wide
      label={row.brand}
      onClose={close}
      title={
        <div className="dp-title">
          <BrandMark brand={row.brand} />
          <div>
            <h2>{row.brand}</h2>
            <p className="dp-meta">
              {row.pnNo && <span>{row.pnNo.toUpperCase()}</span>}
              <WorkStatus status={row.overallStatus} />
              <CampaignState state={row.campaignStatus} />
              <Tags row={row} />
            </p>
          </div>
        </div>
      }
      footer={
        <>
          <span className="dp-saved" role="status">{busy ? "Saving…" : readOnly ? "View only" : "Changes save as you make them"}</span>
          {!readOnly && (isHidden ? (
            <button type="button" className="ui-btn" disabled={busy} onClick={() => run(() => setDeliverableHidden(row.id, false))}>Show this card again</button>
          ) : confirming ? (
            <span className="ui-row">
              <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setConfirming(false)}>Cancel</button>
              <button type="button" className="ui-btn ui-btn-danger" disabled={busy} onClick={async () => {
                if (await run(() => (isLocal ? deleteDeliverable(row.id) : setDeliverableHidden(row.id, true)))) onClose();
              }}>{isLocal ? "Delete for good" : "Hide for everyone"}</button>
            </span>
          ) : (
            <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setConfirming(true)}>
              <Icon name={isLocal ? "trash" : "eyeOff"} />{isLocal ? "Delete card" : "Hide card"}
            </button>
          ))}
        </>
      }
    >
      {error && <p className="ui-error" role="alert">{error}</p>}
      {confirming && (
        <p className="ui-notice">
          {isLocal ? "Deleting this card can't be undone." : "The card disappears from the app for everyone. The sheet isn't changed, and you can bring it back from Filter."}
        </p>
      )}

      <div className="dp-grid">
      <section className="dp-section dp-work">
        <h3>Deliverables {total > 0 && <span>{done} of {total}</span>}</h3>
        {total > 0 && <Progress done={done} total={total} />}
        <ul className="dp-lines">
          {row.deliverables.map((item, i) => (
            <Line key={`${i}-${item.label}`} row={row} item={item} busy={busy} readOnly={readOnly}
              lockedDone={sheetRow?.deliverables[i]?.status === "Completed"}
              startOpen={soloAtOpen && item.status !== "Completed"}
              onComplete={(url) => complete(i, url)}
              onUndo={() => void setLine(i, { status: "Pending" })}
              onRemove={isLocal && !readOnly ? () => void save({ deliverables: row.deliverables.filter((_, x) => x !== i) }) : undefined}
            />
          ))}
          {!row.deliverables.length && <li className="ui-empty">No deliverables listed yet.</li>}
        </ul>
        {isLocal && !readOnly && (
          <form className="ui-row" onSubmit={async (e) => {
            e.preventDefault();
            const label = newLine.trim();
            if (label && await save({ deliverables: [...row.deliverables, { label, status: "Pending" }] })) setNewLine("");
          }}>
            <input className="ui-input" value={newLine} onChange={(e) => setNewLine(e.target.value)} placeholder="Add a deliverable" aria-label="New deliverable" />
            <button type="submit" className="ui-btn" disabled={busy || !newLine.trim()}>Add</button>
          </form>
        )}
      </section>

      <aside className="dp-side">
      <section className="dp-section">
        <h3>Payment <PaymentLabel row={row} /></h3>
        <div className="dp-steps">
          {PAYMENT_LABEL.slice(1).map((label, i) => {
            const fromSheet = i + 1 <= (sheetRow?.paymentStep ?? 0);
            return (
              <button key={label} type="button" aria-pressed={i < row.paymentStep} disabled={busy || readOnly || fromSheet}
                title={fromSheet ? "Marked in the sheet" : undefined} onClick={() => setPayment(i + 1)}>
                <i aria-hidden="true">{i < row.paymentStep && <Icon name="check" size={11} />}</i>{label}
              </button>
            );
          })}
        </div>
        <label className="ui-check">
          <input type="checkbox" checked={advance} disabled={busy || readOnly} onChange={() => void save({ advanceReceived: !advance })} />
          Advance received
        </label>
      </section>

      <section className="dp-section">
        <h3>Publishing</h3>
        <dl className="dp-facts">
          <dt>{late ? "Past go-live" : "Goes live"}</dt>
          <dd data-late={late || undefined}>
            {isLocal && !readOnly
              ? <input type="date" className="ui-input" aria-label="Go-live date" value={row.goLiveDate ?? ""} disabled={busy} onChange={(e) => void save({ goLiveDate: e.target.value || undefined })} />
              : row.goLiveDate ? formatDay(row.goLiveDate) : "No date"}
          </dd>
          {row.month && <><dt>Month</dt><dd>{row.month}</dd></>}
        </dl>
        {!isLocal && <p className="ui-hint">The date is set in the Google Sheet.</p>}
      </section>

      <section className="dp-section">
        <h3>Contact and reference</h3>
        <dl className="dp-facts">
          {row.pocName && <><dt>Contact</dt><dd>{[row.pocName, row.pocCompany].filter(Boolean).join(", ")}</dd></>}
          {row.pnNo && <><dt>PN number</dt><dd>{row.pnNo.toUpperCase()} <CopyButton text={row.pnNo.toUpperCase()} label="Copy" className="ui-link" /></dd></>}
          {row.invoiceNumber && <><dt>Invoice</dt><dd>{row.invoiceNumber}</dd></>}
        </dl>
      </section>
      </aside>

      <section className="dp-section dp-notes">
        <label className="ui-field">
          <h3>Notes</h3>
          <textarea rows={3} readOnly={readOnly} value={noteDraft ?? row.note} onChange={(e) => setNoteDraft(e.target.value)} />
        </label>
        {noteChanged && <button type="button" className="ui-btn" disabled={busy} onClick={() => void saveNote()}>Save note</button>}
      </section>

      {!!row.activityLog?.length && (
        <section className="dp-section dp-log">
          <h3>Activity</h3>
          <ul className="dp-activity">
            {[...row.activityLog].reverse().slice(0, 8).map((e, i) => <li key={i}><span>{e.message}</span><time>{onDay(e.createdAt)}</time></li>)}
          </ul>
        </section>
      )}
      </div>
    </Dialog>
  );
}
