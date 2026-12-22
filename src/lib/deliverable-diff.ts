import type { DeliverableItem, DeliverableRow } from "@/app/api/deliverables/route";
import { occurrenceKeys } from "@/lib/deliverable-merge";

export interface CompletedDeliverable {
  row: DeliverableRow;
  item: DeliverableItem;
}

/**
 * Compares the previous and new deliverable-overrides maps and returns every
 * deliverable item that just transitioned to "Completed" in this write.
 * Shared by every side-effect that should fire on completion (Activepieces
 * webhook, Sheet write-back) so they agree on exactly what counts as "new".
 */
export function findNewlyCompleted(
  previousOverrides: Record<string, DeliverableRow>,
  newOverrides: Record<string, DeliverableRow>
): CompletedDeliverable[] {
  const found: CompletedDeliverable[] = [];

  for (const row of Object.values(newOverrides)) {
    if (!row?.deliverables) continue;
    const prevRow = previousOverrides[row.id];

    const prevItems = prevRow?.deliverables ?? [];
    const prevKeys = occurrenceKeys(prevItems);
    const keys = occurrenceKeys(row.deliverables);

    row.deliverables.forEach((item, i) => {
      // completedAt is only set by completing in the app, so lines that were
      // already Completed in the sheet never count as new.
      if (item.status !== "Completed" || !item.completedAt) return;

      const prevItem = prevItems[prevKeys.indexOf(keys[i])];
      if (prevItem?.status !== "Completed") found.push({ row, item });
    });
  }

  return found;
}
