"use client";

import { memo, useState } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Icon } from "@/components/ui/Icon";
import { formatDay } from "@/lib/deliverable-view";
import { CampaignMenu } from "./CampaignMenu";
import { BrandMark, campaignFacts, CampaignState, PaymentLabel, Progress, Tags, WorkStatus } from "./CampaignParts";

interface Props { row: DeliverableRow; hidden: boolean; selected: boolean; canEdit: boolean; onOpen: (id: string) => void }

/** Lines listed on a card before "2 more". Keeps cards in a row close in height. */
const MAX_LINES = 3;

/** One line of the list. The campaign name is the button; it covers the whole line. */
export const DeliverableListRow = memo(function DeliverableListRow({ row, hidden, selected, canEdit, onOpen }: Props) {
  const { total, done, late, highlight } = campaignFacts(row);
  const work = row.deliverables.map((d) => d.label).join(", ") || "Nothing listed";
  return (
    <div className="dl-row" data-highlight={highlight} data-hidden={hidden || undefined} data-selected={selected || undefined}>
      <div className="dl-name">
        <BrandMark brand={row.brand} />
        <div>
          <div className="dl-brand"><button type="button" className="dl-open" onClick={() => onOpen(row.id)}>{row.brand || "No brand"}</button><Tags row={row} /></div>
          <small className="dl-work" title={work}>{hidden ? `Hidden · ${work}` : work}</small>
        </div>
      </div>
      <span className="dl-pn">{row.pnNo.toUpperCase()}</span>
      <span className="dl-contact">{row.pocName}{row.pocCompany && <small>{row.pocCompany}</small>}</span>
      <span className="dl-progress"><Progress done={done} total={total} /><span>{done}/{total}</span></span>
      <span className="dl-status"><WorkStatus status={row.overallStatus} /><CampaignState state={row.campaignStatus} /></span>
      <span className="dl-date" data-late={late || undefined} data-none={!row.goLiveDate || undefined}>{row.goLiveDate ? formatDay(row.goLiveDate) : "No date"}{late && <small>Past go-live</small>}</span>
      <span className="dl-pay"><PaymentLabel row={row} /></span>
      <CampaignMenu row={row} hidden={hidden} canEdit={canEdit} onOpen={onOpen} />
    </div>
  );
});

/** Who, how far, what's left, when and paid or not, in that order. */
export const DeliverableCard = memo(function DeliverableCard({ row, hidden, selected, canEdit, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false);
  const { total, done, late, highlight, contact } = campaignFacts(row);
  // Work still to do comes first, so "2 more" never hides it behind finished lines.
  const lines = [...row.deliverables].sort((a, b) => Number(a.status === "Completed") - Number(b.status === "Completed"));
  const more = lines.length > MAX_LINES + 1 ? lines.length - MAX_LINES : 0;
  return (
    <article className="dl-card" data-highlight={highlight} data-hidden={hidden || undefined} data-selected={selected || undefined}>
      <header className="dl-card-head">
        <BrandMark brand={row.brand} />
        <div>
          <h3><button type="button" className="dl-open" onClick={() => onOpen(row.id)}>{row.brand || "No brand"}</button></h3>
          <small>{[row.pnNo.toUpperCase(), contact].filter(Boolean).join(" · ")}</small>
        </div>
        <CampaignMenu row={row} hidden={hidden} canEdit={canEdit} onOpen={onOpen} />
      </header>
      <div className="dl-card-status">
        <WorkStatus status={row.overallStatus} />
        <CampaignState state={row.campaignStatus} />
        {hidden && <span className="ui-state">Hidden</span>}
        {highlight && <span className="dl-tags"><Tags row={row} /></span>}
      </div>
      {total > 0 && <div className="dl-card-progress"><Progress done={done} total={total} /><span>{done} of {total}</span></div>}
      <ul className="dl-card-lines">
        {(expanded || !more ? lines : lines.slice(0, MAX_LINES)).map((d, i) => (
          <li key={i} data-done={d.status === "Completed"}>
            <i aria-hidden="true">{d.status === "Completed" && <Icon name="check" size={10} />}</i>
            <span title={d.label}>{d.label}</span>
            {d.status === "Completed" && <span className="sr-only">, completed</span>}
          </li>
        ))}
        {!total && <li className="ui-empty">Nothing listed</li>}
      </ul>
      {more > 0 && (
        <button type="button" className="dl-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          <Icon name={expanded ? "up" : "down"} size={14} />{expanded ? "Show fewer" : `${more} more`}
        </button>
      )}
      <footer className="dl-card-foot">
        <span><small>{late ? "Past go-live" : "Goes live"}</small><b data-late={late || undefined} data-none={!row.goLiveDate || undefined}>{row.goLiveDate ? formatDay(row.goLiveDate) : "No date"}</b></span>
        <span><small>{row.overallStatus === "awaiting-payment" ? "Payment due" : "Payment"}</small><PaymentLabel row={row} /></span>
      </footer>
    </article>
  );
});
