import type { DeliverableRow } from "@/app/api/deliverables/route";
import { notifyNewlyCompletedDeliverables } from "@/lib/activepieces-webhook";
import { markNewlyCompletedInSheet } from "@/lib/sheets-write";

/**
 * Everything that follows a saved completion: the Activepieces webhook, and
 * marking the line in the COPY tab. Run it after the save has succeeded; a
 * failure here is logged and never affects the save.
 */
export async function runCompletionEffects(
  previous: Record<string, DeliverableRow>,
  next: Record<string, DeliverableRow>,
) {
  const results = await Promise.allSettled([
    notifyNewlyCompletedDeliverables(previous, next),
    markNewlyCompletedInSheet(previous, next),
  ]);
  for (const r of results) {
    if (r.status === "rejected") console.error("[completion-effects] failed:", r.reason);
  }
}
