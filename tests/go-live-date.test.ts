import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { parseGoLiveDate } from "../src/lib/go-live-date.ts";

test("a weekday decides the year when the sheet leaves it out", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-22T06:00:00Z") });
  assert.equal(parseGoLiveDate("23 Nov Mon"), "2026-11-23");
  assert.equal(parseGoLiveDate("3 Nov Tue"), "2026-11-03");
  assert.equal(parseGoLiveDate("8 Jan Fri"), "2027-01-08");
  assert.equal(parseGoLiveDate("7 January 2027"), "2027-01-07");
  assert.equal(parseGoLiveDate("13 December 2026"), "2026-12-13");
  assert.equal(parseGoLiveDate("5 March"), "2027-03-05");
  mock.timers.reset();
});
