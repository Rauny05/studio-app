import { NextRequest, NextResponse } from "next/server";
import { can, getApiUser, DELIVERABLE_READERS } from "@/lib/api-user";
import { getSheetRows, SheetPrivateError } from "@/lib/sheet-source";

export interface DeliverableItem {
  id?: string;
  label: string;
  type?: string;
  status: "Pending" | "Completed";
  completedAt?: string;
  completedBy?: string;
  publishedUrl?: string;
  emailDrafted?: boolean;
}

export interface ActivityEntry {
  type: "deliverable_completed" | "email_generated" | "url_added";
  message: string;
  deliverableId?: string;
  deliverableLabel?: string;
  createdAt: string;
}

export interface DeliverableRow {
  id: string;
  pnNo: string;
  brand: string;
  deliverables: DeliverableItem[];
  poc: string;
  pocName: string;
  pocCompany: string;
  emailSent: boolean;
  advance50: boolean;
  payment100: boolean;
  invoiceNumber: string;
  note: string;
  paymentStep: 0 | 1 | 2 | 3;
  overallStatus: "pending" | "in-progress" | "awaiting-payment" | "done";
  month: string;
  goLiveDate?: string;       // YYYY-MM-DD
  campaignStatus?: "open" | "closed"; // sheet "Status" column
  activityLog?: ActivityEntry[];
  /** Set in the app, separate from the sheet's payment columns. */
  advanceReceived?: boolean;
}

/** Sheet rows only, with no saved app state. Used by the phone apps and Settings. */
export async function GET(req: NextRequest) {
  const user = await getApiUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, DELIVERABLE_READERS, "view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    return NextResponse.json({ deliverables: await getSheetRows() });
  } catch (err) {
    if (err instanceof SheetPrivateError) {
      return NextResponse.json(
        { error: "sheet_private", message: "The Google Sheet is private. Share it as 'Anyone with the link → Viewer'." },
        { status: 403 },
      );
    }
    console.error("Deliverables error:", err);
    return NextResponse.json({ error: "Could not read the sheet" }, { status: 502 });
  }
}
