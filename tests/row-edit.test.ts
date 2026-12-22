import { test } from "node:test";
import assert from "node:assert/strict";
import type { DeliverableRow } from "../src/app/api/deliverables/route.ts";
import { applyRowEdit, mergeAll, unwrapOverrides, unwrapRows } from "../src/lib/deliverable-merge.ts";

const row = (patch: Partial<DeliverableRow> = {}): DeliverableRow => ({
  id: "a1", pnNo: "a1", brand: "Acme", poc: "", pocName: "", pocCompany: "", month: "", note: "", invoiceNumber: "",
  emailSent: false, advance50: false, payment100: false, paymentStep: 0, overallStatus: "pending",
  deliverables: [{ label: "Reel", status: "Pending" }, { label: "Story", status: "Pending" }],
  ...patch,
});
const complete = (r: DeliverableRow, i: number): DeliverableRow => ({
  ...r, deliverables: r.deliverables.map((d, n) => (n === i ? { ...d, status: "Completed" as const, completedAt: "t" } : d)),
});

test("two people completing different lines of one card both count", () => {
  const base = row();
  const first = applyRowEdit(base, base, complete(base, 0));
  const second = applyRowEdit(first, base, complete(base, 1));
  assert.deepEqual(second.deliverables.map((d) => d.status), ["Completed", "Completed"]);
  assert.equal(second.overallStatus, "awaiting-payment");
});

test("changing the note does not undo someone's payment tick", () => {
  const base = row();
  const saved = applyRowEdit(base, base, { ...base, payment100: true });
  const next = applyRowEdit(saved, base, { ...base, note: "hello" });
  assert.equal(next.payment100, true);
  assert.equal(next.note, "hello");
});

test("undoing a completion works", () => {
  const done = complete(row(), 0);
  assert.equal(applyRowEdit(done, done, row()).deliverables[0].status, "Pending");
});

test("wrapped phone-app data is read as the flat map", () => {
  assert.deepEqual(Object.keys(unwrapOverrides({ b2: row({ id: "b2" }), overrides: { a1: row() } })).sort(), ["a1", "b2"]);
  assert.equal(unwrapRows({ rows: [row()] }).length, 1);
  assert.deepEqual(unwrapRows(null), []);
});

test("a completion saved under an old row number follows its brand", () => {
  const sheet = row({ id: "nopn-luminous", pnNo: "", brand: "Luminous" });
  const saved = complete(row({ id: "row-618", pnNo: "", brand: "Luminous" }), 0);
  assert.equal(mergeAll([sheet], { "row-618": saved }, [])[0].deliverables[0].status, "Completed");
});
