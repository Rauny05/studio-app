import type { DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";
import { parseGoLiveDate } from "./go-live-date.ts";
import { parseMonth } from "./pn-month.ts";
import { computeOverallStatus } from "./deliverable-merge.ts";

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') inQuotes = false;
      else field += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ",") { current.push(field); field = ""; }
    else if (char === "\n") { current.push(field); field = ""; rows.push(current); current = []; }
    else if (char !== "\r") field += char;
  }
  if (current.length > 0 || field) { current.push(field); rows.push(current); }
  return rows;
}

function parseDeliverables(raw: string): DeliverableItem[] {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => ({
      label: line.replace(/\s*-\s*(Pending|Completed)\s*$/i, "").trim(),
      status: /completed/i.test(line) ? "Completed" : "Pending",
    }));
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function parseSheetRows(csv: string): DeliverableRow[] {
  const rows = parseCSV(csv);

  // Resolve columns by header name so inserted columns don't shift the mapping.
  const headers = (rows[0] ?? []).map((h) => (h ?? "").replace(/\s+/g, " ").trim().toLowerCase());
  const find = (name: string) => headers.findIndex((h) => h.startsWith(name));
  const C = {
    status: find("status"), pn: find("pn no"), brand: find("brand"), del: find("deliverables"),
    poc: find("poc"), live: find("go live"), email: find("email sent"), adv: find("50%"),
    pay: find("100%"), inv: find("invoice"), note: find("note"),
  };
  if (C.pn === -1 || C.brand === -1 || C.del === -1) {
    throw new Error("Sheet header row is missing PN No., Brand or Deliverables");
  }

  const out: DeliverableRow[] = [];
  const usedIds = new Set<string>();

  for (const row of rows.slice(1)) {
    const cell = (i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
    const yes = (i: number) => cell(i).toLowerCase() === "yes";

    const brand = cell(C.brand);
    if (!brand) continue;
    const pnNo = cell(C.pn);

    // Rows without a PN are keyed by brand. A row number would move onto a
    // different campaign as soon as someone inserts a row.
    const baseId = pnNo || `nopn-${slug(brand)}`;
    let id = baseId;
    for (let n = 2; usedIds.has(id); n++) id = `${baseId}~${n}`;
    usedIds.add(id);

    const st = cell(C.status).toLowerCase();
    const emailSent = yes(C.email), advance50 = yes(C.adv), payment100 = yes(C.pay);
    const deliverables = parseDeliverables(cell(C.del));
    const poc = cell(C.poc);
    const [pocName, ...company] = poc.split(" - ");
    const goLiveDate = parseGoLiveDate(cell(C.live));

    out.push({
      id, pnNo, brand, deliverables, poc,
      pocName: pocName.trim(),
      pocCompany: company.join(" - ").trim(),
      emailSent, advance50, payment100,
      invoiceNumber: cell(C.inv),
      note: cell(C.note),
      paymentStep: payment100 ? 3 : advance50 ? 2 : emailSent ? 1 : 0,
      overallStatus: computeOverallStatus(deliverables, payment100),
      month: parseMonth(pnNo),
      ...(goLiveDate ? { goLiveDate } : {}),
      ...(st === "open" || st === "closed" ? { campaignStatus: st } : {}),
    });
  }
  return out;
}
