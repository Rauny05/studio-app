import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSheetRows } from "../src/lib/sheet-parse.ts";

const HEAD = "Campaign Accepted On,Status,PN No.,Brand/Device,Deliverables,POC,Go live Date,Email Sent,50% Advance,100% Payment,Invoice Number,NOTE\n";

test("columns are found by name and multi-line cells are read", () => {
  const [row] = parseSheetRows(HEAD + '1 Dec,Open,de26-01,"Acme, Inc","1 Reel - Completed\n1 Story - Pending",Sam - Agency,7 January 2027,Yes,Yes,,INV1,hi\n');
  assert.equal(row.id, "de26-01");
  assert.equal(row.brand, "Acme, Inc");
  assert.deepEqual(row.deliverables.map((d) => d.status), ["Completed", "Pending"]);
  assert.equal(row.goLiveDate, "2027-01-07");
  assert.equal(row.campaignStatus, "open");
  assert.equal(row.paymentStep, 2);
});

test("a row without a PN keeps its id when rows are inserted above it", () => {
  const lum = ",,,Luminous,1 Reel - Pending,,,,,,,\n";
  const before = parseSheetRows(HEAD + lum);
  const after = parseSheetRows(HEAD + ",,x1,Other,1 Reel,,,,,,,\n" + lum);
  assert.equal(before[0].id, after[1].id);
});

test("repeated ids stay unique", () => {
  const row = ",,,Same,1 Reel,,,,,,,\n";
  assert.deepEqual(parseSheetRows(HEAD + row + row).map((r) => r.id), ["nopn-same", "nopn-same~2"]);
});

test("a missing header is an error, not an empty list", () => {
  assert.throws(() => parseSheetRows("a,b\n1,2\n"));
});
