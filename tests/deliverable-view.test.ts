import assert from "node:assert/strict";
import test from "node:test";
import type { DeliverableRow } from "../src/app/api/deliverables/route.ts";
import { applyFilters, completionEmail, formatDay, goLives, inTab, monogram, nextPn, NO_FILTERS, sortRows } from "../src/lib/deliverable-view.ts";

const row = (o: Partial<DeliverableRow>): DeliverableRow => ({
  id: "x", pnNo: "", brand: "Brand", deliverables: [{ label: "1 IG Reel", status: "Pending" }], poc: "", pocName: "", pocCompany: "",
  emailSent: false, advance50: false, payment100: false, invoiceNumber: "", note: "", paymentStep: 0, overallStatus: "pending", month: "", ...o,
});

test("every status lands in exactly one of the three working tabs", () => {
  for (const overallStatus of ["pending", "in-progress", "awaiting-payment", "done"] as const) {
    const r = row({ overallStatus });
    assert.equal((["active", "awaiting", "done"] as const).filter((t) => inTab(r, t)).length, 1);
    assert.ok(inTab(r, "all"));
  }
});

test("filters combine, and an agency matches either of its names", () => {
  const rows = [row({ id: "a", pocCompany: "Pianosa", note: "TBTS shoot" }), row({ id: "b", pocName: "Jonathan" }), row({ id: "c" })];
  const ids = (f: object, q = "") => applyFilters(rows, { ...NO_FILTERS, ...f }, q).map((r) => r.id);
  assert.deepEqual(ids({ agency: "Jonathan/Pianosa" }), ["a", "b"]);
  assert.deepEqual(ids({ agency: "Jonathan/Pianosa", tag: "tbts" }), ["a"]);
  assert.deepEqual(ids({}, " PIANOSA "), []);
  assert.deepEqual(ids({}, "shoot"), ["a"]);
});

test("go-live order: soonest first, then past, then undated", () => {
  const rows = ["2026-01-01", undefined, "2026-12-30", "2026-12-24", "2026-11-01"].map((goLiveDate, i) => row({ id: String(i), goLiveDate }));
  assert.deepEqual(sortRows(rows, "golive", "2026-12-22").map((r) => r.id), ["3", "2", "4", "0", "1"]);
});

test("Today: late only while work is left, upcoming within the window", () => {
  const done = [{ label: "1 IG Reel", status: "Completed" as const }];
  const { late, upcoming } = goLives([
    row({ id: "late", goLiveDate: "2026-12-01" }), row({ id: "finished", goLiveDate: "2026-12-01", deliverables: done }),
    row({ id: "today", goLiveDate: "2026-12-22" }), row({ id: "far", goLiveDate: "2027-03-01" }),
  ], "2026-12-22");
  assert.deepEqual([late.map((r) => r.id), upcoming.map((r) => r.id)], [["late"], ["today"]]);
});

test("the email counts the posted line as completed, one of two identical lines only", () => {
  const r = row({ brand: "Samsung", pocName: "Asha", deliverables: [{ label: "1 IG Reel", status: "Pending" }, { label: "1 IG Reel", status: "Pending" }] });
  const { subject, body } = completionEmail(r, r.deliverables[0], "https://x.test/1", new Date(2026, 11, 22));
  assert.equal(subject, "Samsung 1 IG Reel posted");
  assert.match(body, /^Hi Salil,/);
  assert.match(body, /Reel link: https:\/\/x\.test\/1/);
  assert.match(body, /1 IG Reel - Completed\n1 IG Reel - Pending/);
});

test("dates and the next PN number", () => {
  assert.equal(formatDay("2026-12-23", "2026-12-22"), "Tomorrow");
  assert.match(formatDay("2027-01-07", "2026-12-22"), /^Thu,? 7 Jan$/);
  assert.match(formatDay("2025-02-03", "2026-12-22"), /2025$/);
  assert.equal(nextPn([row({ pnNo: "dec26-01" }), row({ pnNo: "DEC26-02" })], new Date(2026, 11, 22)), "DEC26-03");
});

test("the open and closed buttons use the sheet's own campaign status", () => {
  const rows = [row({ id: "a", campaignStatus: "open" }), row({ id: "b", campaignStatus: "closed" }), row({ id: "c" })];
  assert.deepEqual(applyFilters(rows, { ...NO_FILTERS, campaign: "open" }, "").map((r) => r.id), ["a"]);
  assert.deepEqual(applyFilters(rows, { ...NO_FILTERS, campaign: "closed" }, "").map((r) => r.id), ["b"]);
});

test("monogram takes two letters and survives odd names", () => {
  assert.equal(monogram("Amazon Alexa for Shopping"), "AA");
  assert.equal(monogram("iQOO 16 Series"), "IQ");
  assert.equal(monogram("“vivo x500 pro”"), "VX");
  assert.equal(monogram("V"), "V");
  assert.equal(monogram(" - "), "?");
});
