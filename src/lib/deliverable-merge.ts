import type { DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";

export function computeOverallStatus(deliverables: DeliverableItem[], payment100: boolean): DeliverableRow["overallStatus"] {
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
  // Same rule for payments: a "Yes" in the sheet always counts, and an older
  // save must not hide it.
  const payment100 = row.payment100 || ov.payment100;
  return {
    ...ov,
    emailSent: row.emailSent || ov.emailSent,
    advance50: row.advance50 || ov.advance50,
    payment100,
    paymentStep: Math.max(row.paymentStep, ov.paymentStep ?? 0) as DeliverableRow["paymentStep"],
    invoiceNumber: ov.invoiceNumber || row.invoiceNumber,
    note: ov.note || row.note,
    id: row.id,
    pnNo: row.pnNo,
    brand: row.brand,
    poc: row.poc,
    pocName: row.pocName,
    pocCompany: row.pocCompany,
    month: row.month,
    deliverables,
    overallStatus: computeOverallStatus(deliverables, payment100),
    goLiveDate: row.goLiveDate ?? ov.goLiveDate,
    campaignStatus: row.campaignStatus,
  };
}

type Overrides = Record<string, DeliverableRow>;

/** The phone apps and an old Dashboard build wrap the map as { overrides: {...} }. Always return the flat map. */
export function unwrapOverrides(data: unknown): Overrides {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const { overrides: nested, ...flat } = data as Record<string, unknown>;
  const isMap = !!nested && typeof nested === "object" && !("id" in (nested as object));
  const all = isMap ? { ...(nested as object), ...flat } : flat;
  return Object.fromEntries(
    Object.entries(all).filter(([, v]) => !!v && typeof v === "object" && "id" in (v as object)),
  ) as Overrides;
}

/** Same for locally created rows, which the phone apps wrap as { rows: [...] }. */
export function unwrapRows(data: unknown): DeliverableRow[] {
  if (Array.isArray(data)) return data as DeliverableRow[];
  const rows = (data as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? (rows as DeliverableRow[]) : [];
}

/** Every card as the app shows it: app-created rows first, then the sheet, each with its saved state. */
export function mergeAll(rows: DeliverableRow[], overrides: Overrides, localRows: DeliverableRow[]): DeliverableRow[] {
  // Rows without a PN used to be saved under their row number ("row-618").
  const legacyByBrand = new Map(
    Object.entries(overrides).filter(([id]) => /^row-\d+$/.test(id)).map(([, ov]) => [ov.brand, ov]),
  );
  const local = localRows.map((row) => {
    const ov = overrides[row.id];
    return ov ? { ...ov, goLiveDate: ov.goLiveDate ?? row.goLiveDate } : row;
  });
  const sheet = rows.map((row) =>
    mergeSheetRow(row, overrides[row.id] ?? (row.pnNo ? undefined : legacyByBrand.get(row.brand))),
  );
  return [...local, ...sheet];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const itemState = (d?: DeliverableItem) =>
  d && [d.label, d.status, d.type, d.completedAt, d.completedBy, d.publishedUrl, d.emailDrafted].map((v) => v ?? null);

/**
 * Applies one person's edit on top of whatever is saved now. `base` is the card
 * as they opened it and `next` is the card as they saved it. Only what they
 * changed is applied, so a colleague's save to the same card in between survives.
 */
export function applyRowEdit(current: DeliverableRow, base: DeliverableRow, next: DeliverableRow): DeliverableRow {
  const out = { ...current } as Record<string, unknown>;
  const b = base as unknown as Record<string, unknown>;
  const n = next as unknown as Record<string, unknown>;
  for (const field of Object.keys(n)) {
    if (!same(n[field], b[field])) out[field] = n[field];
  }

  const byKey = (items: DeliverableItem[]) => {
    const keys = occurrenceKeys(items);
    return new Map(items.map((d, i) => [keys[i], d]));
  };
  const baseItems = byKey(base.deliverables);
  const currentItems = byKey(current.deliverables ?? []);
  const nextKeys = occurrenceKeys(next.deliverables);
  const deliverables = next.deliverables.map((d, i) => {
    const touched = !same(itemState(d), itemState(baseItems.get(nextKeys[i])));
    return touched ? d : currentItems.get(nextKeys[i]) ?? d;
  });
  // Lines a colleague added since this card was opened.
  currentItems.forEach((d, key) => {
    if (!baseItems.has(key) && !nextKeys.includes(key)) deliverables.push(d);
  });

  const log = current.activityLog ?? [];
  const added = (next.activityLog ?? []).filter((e) => !log.some((x) => same(x, e)));

  const row = { ...(out as unknown as DeliverableRow), id: next.id, deliverables };
  if (log.length || added.length) row.activityLog = [...log, ...added];
  row.overallStatus = computeOverallStatus(deliverables, row.payment100);
  // The go-live date belongs to the sheet. A stored copy would go stale.
  // Cards made in the app have no sheet row, so theirs is kept.
  if (!row.id.startsWith("local-")) delete row.goLiveDate;
  return row;
}
