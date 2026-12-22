"use client";

import { useState } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Icon } from "@/components/ui/Icon";
import { useDismiss } from "@/hooks/use-dismiss";
import { deleteDeliverable, setDeliverableHidden } from "@/lib/deliverables-client";

/** Quick actions on a card or list line. Hiding and deleting ask first. */
export function CampaignMenu({ row, hidden, canEdit, onOpen }: {
  row: DeliverableRow; hidden: boolean; canEdit: boolean; onOpen: (id: string) => void;
}) {
  const { open, setOpen, ref } = useDismiss<HTMLDivElement>();
  const [step, setStep] = useState<"idle" | "confirm" | "busy" | "failed">("idle");
  const isLocal = row.id.startsWith("local-");
  const links = row.deliverables.filter((d) => d.publishedUrl);

  async function run(action: () => Promise<unknown>) {
    setStep("busy");
    try { await action(); setOpen(false); setStep("idle"); } catch { setStep("failed"); }
  }

  return (
    <div className="ui-menu-wrap dl-menu" ref={ref} data-open={open || undefined}>
      <button type="button" className="ui-icon-btn" aria-expanded={open} aria-label={`Actions for ${row.brand || "campaign"}`}
        onClick={() => { setStep("idle"); setOpen((v) => !v); }}><Icon name="more" size={18} /></button>
      {open && (
        <div className="ui-menu">
          {step === "confirm" ? (
            <>
              <p>{isLocal ? "Deleting this card can't be undone." : "This hides the card for everyone. The sheet isn't changed."}</p>
              <button type="button" data-danger onClick={() => run(() => (isLocal ? deleteDeliverable(row.id) : setDeliverableHidden(row.id, true)))}>
                <Icon name={isLocal ? "trash" : "eyeOff"} />{isLocal ? "Delete for good" : "Hide for everyone"}
              </button>
              <button type="button" onClick={() => setStep("idle")}><Icon name="close" />Cancel</button>
            </>
          ) : (
            <>
              {step === "failed" && <p role="alert">That didn&apos;t save. Check your connection and try again.</p>}
              <button type="button" onClick={() => { setOpen(false); onOpen(row.id); }}><Icon name="deliverables" />Open details</button>
              {links.map((d, i) => (
                <a key={i} href={d.publishedUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><Icon name="external" />View {d.label}</a>
              ))}
              {row.pnNo && (
                <button type="button" onClick={() => run(() => navigator.clipboard.writeText(row.pnNo.toUpperCase()))}><Icon name="copy" />Copy {row.pnNo.toUpperCase()}</button>
              )}
              {canEdit && <hr />}
              {canEdit && (hidden
                ? <button type="button" disabled={step === "busy"} onClick={() => run(() => setDeliverableHidden(row.id, false))}><Icon name="refresh" />Show this card again</button>
                : <button type="button" disabled={step === "busy"} onClick={() => setStep("confirm")}><Icon name={isLocal ? "trash" : "eyeOff"} />{isLocal ? "Delete card" : "Hide card"}</button>)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
