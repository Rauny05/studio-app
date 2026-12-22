/** Pure helpers behind the deliverable screens: what to show, in which order, and the wording. */
import type { DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";

export type Tab = "active" | "awaiting" | "done" | "all";

/** Production only. Work can be complete while its payment is still due. */
export const WORK: Record<DeliverableRow["overallStatus"], { key: "idle" | "progress" | "done"; label: string }> = {
  pending: { key: "idle", label: "Not started" }, "in-progress": { key: "progress", label: "In progress" },
  "awaiting-payment": { key: "done", label: "Delivered" }, done: { key: "done", label: "Delivered" },
};
export const PAYMENT_LABEL = ["Unpaid", "Email sent", "50% received", "Paid"] as const;
export const AGENCIES = ["LWT", "Momentum", "Jonathan/Pianosa", "Sociowash", "Socialcurrent"];

export const TYPE_LABEL = {
  reel: "Reel", story: "Story", youtube: "YouTube or video", post: "Post", podcast: "Podcast", general: "Other",
} as const;
export type LineType = keyof typeof TYPE_LABEL;

export function lineType(label: string): LineType {
  const l = label.toLowerCase();
  if (l.includes("reel")) return "reel";
  if (l.includes("stor")) return "story";
  if (l.includes("youtube") || l.includes("video")) return "youtube";
  if (l.includes("podcast") || l.includes("episode")) return "podcast";
  if (l.includes("post") || l.includes("ig ") || l.includes("instagram")) return "post";
  return "general";
}

const texts = (r: DeliverableRow) => [r.pnNo, r.brand, r.poc, r.note, r.invoiceNumber, ...r.deliverables.map((d) => d.label)];
export const isTbts = (r: DeliverableRow) => texts(r).some((t) => /\bTBTS\b/i.test(t));
export const isCollab = (r: DeliverableRow) => texts(r).some((t) => /collab/i.test(t));

/** `query` must be lower case. */
export const rowMatches = (r: DeliverableRow, query: string) => texts(r).some((t) => t?.toLowerCase().includes(query));

/** "Jonathan/Pianosa" matches either name, in the contact or the company. */
function matchesAgency(r: DeliverableRow, agency: string): boolean {
  const who = `${r.pocName} ${r.pocCompany}`.toLowerCase();
  return agency.toLowerCase().split("/").some((part) => who.includes(part.trim()));
}

export const inTab = (r: DeliverableRow, tab: Tab) =>
  tab === "all" ||
  (tab === "active" && (r.overallStatus === "pending" || r.overallStatus === "in-progress")) ||
  (tab === "awaiting" && r.overallStatus === "awaiting-payment") ||
  (tab === "done" && r.overallStatus === "done");

export interface Filters {
  brand: string; contact: string; agency: string; month: string; payment: string; type: string; campaign: string; tag: string;
}
export const NO_FILTERS: Filters = { brand: "", contact: "", agency: "", month: "", payment: "", type: "", campaign: "", tag: "" };

export function applyFilters(rows: DeliverableRow[], f: Filters, search: string): DeliverableRow[] {
  const q = search.trim().toLowerCase();
  return rows.filter((r) =>
    (!f.brand || r.brand.trim() === f.brand) &&
    (!f.contact || r.pocName === f.contact) &&
    (!f.agency || matchesAgency(r, f.agency)) &&
    (!f.month || r.month === f.month) &&
    (!f.payment || String(r.paymentStep) === f.payment) &&
    (!f.type || r.deliverables.some((d) => lineType(d.label) === f.type)) &&
    (!f.campaign || r.campaignStatus === f.campaign) &&
    (!f.tag || (f.tag === "tbts" ? isTbts(r) : isCollab(r))) &&
    (!q || rowMatches(r, q)),
  );
}

export type Sort = "sheet" | "golive" | "brand" | "payment";
export const SORT_LABEL: Record<Sort, string> = {
  sheet: "Newest first", golive: "Go-live date", brand: "Brand A to Z", payment: "Payment stage",
};

export function sortRows(rows: DeliverableRow[], sort: Sort, today: string): DeliverableRow[] {
  if (sort === "sheet") return rows;
  // Upcoming first (soonest on top), then past (most recent on top), then undated.
  const rank = (d?: string) => (!d ? 2 : d >= today ? 0 : 1);
  return [...rows].sort((a, b) => {
    if (sort === "brand") return a.brand.localeCompare(b.brand, undefined, { sensitivity: "base" });
    if (sort === "payment") return a.paymentStep - b.paymentStep;
    const x = a.goLiveDate, y = b.goLiveDate;
    if (rank(x) !== rank(y)) return rank(x) - rank(y);
    if (!x || !y) return 0;
    return rank(x) === 0 ? x.localeCompare(y) : y.localeCompare(x);
  });
}

/** Local calendar date as YYYY-MM-DD, `offset` days from today. */
export function dateStr(offset = 0, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function daysUntil(date: string, today = dateStr()): number {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

export function formatDay(date: string, today = dateStr()): string {
  const days = daysUntil(date, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  // Within half a year the weekday helps more than the year.
  const near = Math.abs(days) < 183;
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", ...(near ? { weekday: "short" } : { year: "numeric" }),
  });
}

/** Two letters for a campaign: "Amazon Alexa" is AA, "Gabit" is Ga, "iQOO 16" is IQ. */
export function monogram(brand: string): string {
  const words = brand.split(new RegExp("[^\\p{L}\\p{N}]+", "u")).filter(Boolean);
  if (!words.length) return "?";
  const [first, second] = words.map((w) => Array.from(w));
  return first[0].toUpperCase() + (second && /\D/.test(second[0]) ? second[0].toUpperCase() : first[1] ?? "");
}

export const pendingLines = (r: DeliverableRow) => r.deliverables.filter((d) => d.status !== "Completed");

/** What Today shows: campaigns past their go-live date with work left, and those coming up. */
export function goLives(rows: DeliverableRow[], today = dateStr(), horizonDays = 30) {
  const dated = rows.filter((r) => r.goLiveDate).sort((a, b) => a.goLiveDate!.localeCompare(b.goLiveDate!));
  return {
    late: dated.filter((r) => r.goLiveDate! < today && pendingLines(r).length > 0).reverse(),
    upcoming: dated.filter((r) => r.goLiveDate! >= today && daysUntil(r.goLiveDate!, today) <= horizonDays),
  };
}

const LINK_LABEL: Record<LineType, string> = {
  reel: "Reel link", story: "Story link", youtube: "Video link", post: "Post link", podcast: "Episode link", general: "Link",
};

/** The completion email, with this line already counted as completed. */
export function completionEmail(row: DeliverableRow, item: DeliverableItem, url: string, date = new Date()) {
  const from = [row.pocName, row.pocCompany].filter(Boolean).join(" - ");
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const list = row.deliverables.map((d) => `${d.label} - ${d === item || d.status === "Completed" ? "Completed" : "Pending"}`);
  return {
    subject: `${row.brand} ${item.label} posted`,
    body: [
      "Hi Salil,", "",
      `${row.brand} ${item.label} posted (${day})`, "",
      `${LINK_LABEL[lineType(item.label)]}: ${url}`, "",
      `List of all deliverables${from ? ` from ${from}` : ""}`,
      ...list, "", "Thanks",
    ].join("\n"),
  };
}

export function paymentSummary(rows: DeliverableRow[]): string {
  const blocks = rows.map((r) => [
    [r.pnNo.toUpperCase(), r.brand].filter(Boolean).join(" · "),
    ...r.deliverables.map((d) => `  • ${d.label}`),
    ...(r.pocName ? [`  Contact: ${r.pocName}`] : []),
  ].join("\n"));
  return [`Awaiting payment (${rows.length})`, ...blocks].join("\n\n");
}

/** Next free number for this month, for example DEC26-07. */
export function nextPn(rows: DeliverableRow[], now = new Date()): string {
  const prefix = `${now.toLocaleDateString("en-US", { month: "short" }).toUpperCase()}${String(now.getFullYear()).slice(-2)}-`;
  const taken = new Set(rows.filter((r) => r.pnNo.toUpperCase().startsWith(prefix)).map((r) => parseInt(r.pnNo.slice(prefix.length), 10)));
  let n = 1;
  while (taken.has(n)) n++;
  return `${prefix}${String(n).padStart(2, "0")}`;
}
