import type { DeliverableRow } from "@/app/api/deliverables/route";
import { MASTER_GID, SHEET_ID } from "@/lib/sheet-config";
import { parseSheetRows } from "@/lib/sheet-parse";

export class SheetPrivateError extends Error {}

/** Raw CSV of the master tab. Read-only. */
export async function fetchMasterCsv(): Promise<string> {
  const res = await fetch(
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${MASTER_GID}`,
    { cache: "no-store", signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) throw new Error(`Failed to fetch sheet (HTTP ${res.status})`);
  const text = await res.text();
  // Google answers with a login page, not CSV, when the sheet isn't shared.
  if (/^\s*<(!doctype|html)/i.test(text)) throw new SheetPrivateError("The Google Sheet is private");
  return text;
}

const TTL_MS = 15_000;
let cached: { at: number; rows: DeliverableRow[] } | null = null;
let inflight: Promise<DeliverableRow[]> | null = null;

/** Parsed master rows. Requests within 15s share one Google fetch; `fresh` skips that. */
export async function getSheetRows(fresh = false): Promise<DeliverableRow[]> {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.rows;
  if (!inflight || fresh) {
    const request = fetchMasterCsv()
      .then((csv) => {
        const rows = parseSheetRows(csv);
        cached = { at: Date.now(), rows };
        return rows;
      })
      .finally(() => { if (inflight === request) inflight = null; });
    inflight = request;
  }
  return inflight;
}
