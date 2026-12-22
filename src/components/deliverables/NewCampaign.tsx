"use client";

import { useState } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Dialog } from "@/components/ui/Dialog";
import { nextPn } from "@/lib/deliverable-view";
import { createDeliverable } from "@/lib/deliverables-client";

/** Adds a campaign that lives in the app only. The sheet is not changed. */
export function NewCampaign({ rows, onClose }: { rows: DeliverableRow[]; onClose: (createdId?: string) => void }) {
  const [form, setForm] = useState(() => ({ brand: "", pnNo: nextPn(rows), lines: "", pocName: "", pocCompany: "", goLiveDate: "", note: "" }));
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const pocName = form.pocName.trim();
    const row: DeliverableRow = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      pnNo: form.pnNo.trim(), brand: form.brand.trim(),
      deliverables: form.lines.split("\n").map((l) => l.trim()).filter(Boolean).map((label) => ({ label, status: "Pending" })),
      poc: pocName, pocName, pocCompany: form.pocCompany.trim(),
      emailSent: false, advance50: false, payment100: false, paymentStep: 0,
      invoiceNumber: "", note: form.note.trim(), overallStatus: "pending",
      month: new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      goLiveDate: form.goLiveDate || undefined,
    };
    try { await createDeliverable(row); onClose(row.id); } catch { setState("failed"); }
  }

  return (
    <Dialog kind="panel" label="New campaign" onClose={() => onClose()} footer={
      <>
        <span className="dp-saved">Saved in the app. The Google Sheet isn&apos;t changed.</span>
        <button type="submit" form="new-campaign" className="ui-btn ui-btn-primary" disabled={!form.brand.trim() || state === "saving"}>
          {state === "saving" ? "Saving…" : "Add campaign"}
        </button>
      </>
    }>
      <form id="new-campaign" className="ui-form" onSubmit={submit}>
        {state === "failed" && <p className="ui-error" role="alert">That didn&apos;t save. Check your connection and try again.</p>}
        <label className="ui-field"><span>Brand or campaign</span><input autoFocus required {...field("brand")} /></label>
        <label className="ui-field"><span>Deliverables <em>one per line</em></span><textarea rows={4} placeholder={"1 Instagram Reel\n2 Stories"} {...field("lines")} /></label>
        <div className="ui-field-pair">
          <label className="ui-field"><span>PN number</span><input {...field("pnNo")} /></label>
          <label className="ui-field"><span>Go-live date</span><input type="date" {...field("goLiveDate")} /></label>
        </div>
        <div className="ui-field-pair">
          <label className="ui-field"><span>Contact</span><input {...field("pocName")} /></label>
          <label className="ui-field"><span>Company or agency</span><input {...field("pocCompany")} /></label>
        </div>
        <label className="ui-field"><span>Notes</span><textarea rows={3} {...field("note")} /></label>
      </form>
    </Dialog>
  );
}
