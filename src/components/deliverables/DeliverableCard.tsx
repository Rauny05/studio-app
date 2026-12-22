import { memo, type CSSProperties } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Icon } from "@/components/ui/Icon";
import { brandHue, formatDay, dateStr, isCollab, isTbts, PAYMENT_LABEL, pendingLines } from "@/lib/deliverable-view";
import { CampaignState, StatusLabel, Tags } from "./DeliverablePanel";

interface Props { row: DeliverableRow; hidden: boolean; onOpen: (id: string) => void }

/** Lines listed on a card before "+2 more". Keeps cards in a row close in height. */
const MAX_LINES = 4;

function facts(row: DeliverableRow) {
  const total = row.deliverables.length, left = pendingLines(row).length;
  return {
    total, done: total - left,
    late: !!row.goLiveDate && row.goLiveDate < dateStr() && left > 0,
    highlight: isTbts(row) ? "tbts" : isCollab(row) ? "collab" : undefined,
    contact: [row.pocName, row.pocCompany].filter(Boolean).join(", "),
    payment: row.advanceReceived && row.paymentStep < 2 ? "Advance received" : PAYMENT_LABEL[row.paymentStep],
  };
}

/** Brand initial on a colour that stays the same for every campaign of that brand. */
function BrandMark({ brand }: { brand: string }) {
  return <span className="dl-mark" style={{ "--hue": brandHue(brand) } as CSSProperties} aria-hidden="true">{brand.replace(/^[\s"'“‘(\[#]+/, "").charAt(0).toUpperCase() || "?"}</span>;
}

/** One line of the list. */
export const DeliverableListRow = memo(function DeliverableListRow({ row, hidden, onOpen }: Props) {
  const { total, done, late, highlight, contact, payment } = facts(row);
  return (
    <button type="button" className="dl-row" data-highlight={highlight} data-hidden={hidden || undefined} onClick={() => onOpen(row.id)}>
      <span className="dl-name">
        <BrandMark brand={row.brand} />
        <span>
          <span className="dl-brand"><strong>{row.brand || "No brand"}</strong><Tags row={row} /></span>
          <small>{[row.pnNo.toUpperCase(), contact, hidden && "Hidden"].filter(Boolean).join(" · ")}</small>
        </span>
      </span>
      <span className="dl-lines">
        <span>{row.deliverables.map((d) => d.label).join(", ") || "Nothing listed"}</span>
        {total > 0 && <small>{done} of {total} done</small>}
      </span>
      <span className="dl-date" data-late={late || undefined}>{row.goLiveDate ? formatDay(row.goLiveDate) : ""}</span>
      <span className="dl-pay">{payment}</span>
      <span className="dl-status"><StatusLabel status={row.overallStatus} /><CampaignState state={row.campaignStatus} /></span>
    </button>
  );
});

/** The same campaign with every deliverable visible. */
export const DeliverableCard = memo(function DeliverableCard({ row, hidden, onOpen }: Props) {
  const { total, done, late, highlight, contact, payment } = facts(row);
  // Work still to do comes first, so "+2 more" never hides it behind finished lines.
  const lines = [...row.deliverables].sort((a, b) => Number(a.status === "Completed") - Number(b.status === "Completed"));
  const more = lines.length - MAX_LINES;
  return (
    <button type="button" className="dl-card" data-status={row.overallStatus} data-highlight={highlight} data-hidden={hidden || undefined} onClick={() => onOpen(row.id)}>
      <span className="dl-card-top">
        <StatusLabel status={row.overallStatus} />
        {hidden && <span>Hidden</span>}
        <CampaignState state={row.campaignStatus} />
      </span>
      <span className="dl-card-title">
        <BrandMark brand={row.brand} />
        <span>
          <strong>{row.brand || "No brand"}</strong>
          <small>{[row.pnNo.toUpperCase(), contact].filter(Boolean).join(" · ")}</small>
        </span>
        <Tags row={row} />
      </span>
      {total > 0 && (
        <span className="dl-card-progress">
          <span className="dl-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done / total})` }} /></span>
          <small>{done} of {total} done</small>
        </span>
      )}
      <span className="dl-card-lines">
        {lines.slice(0, more === 1 ? MAX_LINES + 1 : MAX_LINES).map((d, i) => (
          <span key={i} data-done={d.status === "Completed"}>
            <i aria-hidden="true">{d.status === "Completed" && <Icon name="check" size={11} />}</i>
            <span>{d.label}</span>
          </span>
        ))}
        {more > 1 && <small>+{more} more</small>}
        {!total && <small>Nothing listed</small>}
      </span>
      <span className="dl-card-foot">
        <span><small>Goes live</small><b data-late={late || undefined}>{row.goLiveDate ? formatDay(row.goLiveDate) : "No date"}</b></span>
        <span>
          <small>Payment</small><b>{payment}</b>
          <span className="dl-meter" aria-hidden="true">{[1, 2, 3].map((s) => <i key={s} data-on={s <= row.paymentStep} />)}</span>
        </span>
      </span>
    </button>
  );
});
