"use client";

/** Small pieces shared by the cards, the list, the details window and Today. */
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { dateStr, isCollab, isTbts, monogram, PAYMENT_LABEL, pendingLines, WORK } from "@/lib/deliverable-view";

export function campaignFacts(row: DeliverableRow) {
  const total = row.deliverables.length, left = pendingLines(row).length;
  return {
    total, done: total - left,
    late: !!row.goLiveDate && row.goLiveDate < dateStr() && left > 0,
    highlight: isTbts(row) ? "tbts" : isCollab(row) ? "collab" : undefined,
    contact: [row.pocName, row.pocCompany].filter(Boolean).join(", "),
  };
}

export function BrandMark({ brand }: { brand: string }) {
  return <span className="ui-mark" aria-hidden="true">{monogram(brand)}</span>;
}

export function Tags({ row }: { row: DeliverableRow }) {
  return (
    <>
      {isTbts(row) && <span className="ui-tag" data-tag="tbts">TBTS</span>}
      {isCollab(row) && <span className="ui-tag" data-tag="collab">Collab</span>}
    </>
  );
}

/** How far the work is. Payment has its own label. */
export function WorkStatus({ status }: { status: DeliverableRow["overallStatus"] }) {
  return <span className="ui-status" data-work={WORK[status].key}>{WORK[status].label}</span>;
}

/** The sheet's own Open or Closed for the campaign. */
export function CampaignState({ state }: { state: DeliverableRow["campaignStatus"] }) {
  if (!state) return null;
  return <span className="ui-state" data-state={state}>{state === "open" ? "Open" : "Closed"}</span>;
}

export function PaymentLabel({ row }: { row: DeliverableRow }) {
  const tone = row.paymentStep === 3 ? "done" : row.overallStatus === "awaiting-payment" ? "waiting" : undefined;
  return <b className="ui-pay" data-tone={tone}>{row.advanceReceived && row.paymentStep < 2 ? "Advance received" : PAYMENT_LABEL[row.paymentStep]}</b>;
}

export function Progress({ done, total }: { done: number; total: number }) {
  return <span className="ui-bar" data-full={done === total} aria-hidden="true"><i style={{ transform: `scaleX(${total ? done / total : 0})` }} /></span>;
}
