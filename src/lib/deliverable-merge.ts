import type { DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";

function computeOverallStatus(deliverables: DeliverableItem[], payment100: boolean): DeliverableRow["overallStatus"] {
  if (!deliverables.length) return "pending";
  const allDone = deliverables.every((d) => d.status === "Completed");
  if (allDone && payment100) return "done";
  if (allDone) return "awaiting-payment";
  if (deliverables.some((d) => d.status === "Completed")) return "in-progress";
  return "pending";
}

/**
 * One key per item that stays unique when a sheet cell repeats a line
 * ("1 IG Reel" x4): the label plus its position among identical labels.
 */
export function occurrenceKeys(items: { label: string }[]): string[] {
  const seen = new Map<string, number>();
  return items.map((d) => {
    const label = d.label.trim().toLowerCase();
    const n = seen.get(label) ?? 0;
    seen.set(label, n + 1);
    return `${label}#${n}`;
  });
}

/**
 * Sheet owns the deliverable list, brand and POC so sheet edits always show.
 * The saved override only contributes per-item completion state (matched by
 * label) plus payment/note fields.
 */
export function mergeSheetRow(row: DeliverableRow, ov: DeliverableRow | undefined): DeliverableRow {
  if (!ov) return row;
  const savedItems = ov.deliverables ?? [];
  const savedKeys = occurrenceKeys(savedItems);
  const savedByKey = new Map(savedItems.map((d, i) => [savedKeys[i], d]));
  const sheetKeys = occurrenceKeys(row.deliverables);
  const deliverables = row.deliverables.map((d, i): DeliverableItem => {
    const saved = savedByKey.get(sheetKeys[i]);
    if (!saved) return d;
    // A saved "Pending" must not hide a line the sheet already marks Completed.
    const done = saved.status === "Completed" || d.status === "Completed";
    return { ...d, ...saved, label: d.label, status: done ? "Completed" : "Pending" };
  });
  return {
    ...ov,
    id: row.id,
    pnNo: row.pnNo,
    brand: row.brand,
    poc: row.poc,
    pocName: row.pocName,
    pocCompany: row.pocCompany,
    month: row.month,
    deliverables,
    overallStatus: computeOverallStatus(deliverables, ov.payment100),
    goLiveDate: row.goLiveDate ?? ov.goLiveDate,
    campaignStatus: row.campaignStatus,
  };
}
