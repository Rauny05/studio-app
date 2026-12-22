"use client";

import { useMemo } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Icon } from "@/components/ui/Icon";
import { useDismiss } from "@/hooks/use-dismiss";
import { AGENCIES, lineType, NO_FILTERS, PAYMENT_LABEL, TYPE_LABEL, type Filters } from "@/lib/deliverable-view";

const unique = (values: string[]) => Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
const az = (values: string[]) => unique(values).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
const same = (values: readonly string[]) => values.map((v) => [v, v] as const);

/** Open and Closed have their own buttons next to this menu. */
type Field = Exclude<keyof Filters, "campaign">;

function useOptions(rows: DeliverableRow[]) {
  return useMemo(() => {
    const types = new Set(rows.flatMap((r) => r.deliverables.map((d) => lineType(d.label))));
    return {
      brand: { label: "Brand", options: same(az(rows.map((r) => r.brand))) },
      contact: { label: "Contact", options: same(az(rows.map((r) => r.pocName))) },
      agency: { label: "Agency", options: same(AGENCIES) },
      month: { label: "Month", options: same(unique(rows.map((r) => r.month))) },
      type: { label: "Type", options: Object.entries(TYPE_LABEL).filter(([k]) => types.has(k as keyof typeof TYPE_LABEL)) },
      payment: { label: "Payment", options: PAYMENT_LABEL.map((l, i) => [String(i), l] as const) },
      tag: { label: "Tag", options: [["tbts", "TBTS"], ["collab", "Collab"]] },
    } satisfies Record<Field, { label: string; options: readonly (readonly [string, string])[] }>;
  }, [rows]);
}

export function FilterMenu({ rows, filters, onChange, hiddenCount, showHidden, onShowHidden }: {
  rows: DeliverableRow[];
  filters: Filters;
  onChange: (f: Filters) => void;
  hiddenCount: number;
  showHidden: boolean;
  onShowHidden: (v: boolean) => void;
}) {
  const { open, setOpen, ref } = useDismiss<HTMLDivElement>();
  const fields = useOptions(rows);
  const keys = Object.keys(fields) as Field[];
  const active = keys.filter((k) => filters[k]);

  return (
    <div className="ui-menu-wrap" ref={ref}>
      <button type="button" className="ui-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="filter" />Filter{active.length > 0 && <b className="ui-count">{active.length}</b>}
      </button>
      {open && (
        <div className="ui-menu dl-filters" role="group" aria-label="Filters">
          {keys.map((k) => (
            <label key={k} className="ui-field"><span>{fields[k].label}</span>
              <select value={filters[k]} onChange={(e) => onChange({ ...filters, [k]: e.target.value })}>
                <option value="">Any</option>
                {fields[k].options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          ))}
          {hiddenCount > 0 && (
            <label className="ui-check dl-filters-wide">
              <input type="checkbox" checked={showHidden} onChange={(e) => onShowHidden(e.target.checked)} />
              Show hidden cards ({hiddenCount})
            </label>
          )}
          <div className="ui-row dl-filters-wide">
            <button type="button" className="ui-btn ui-btn-quiet" disabled={!active.length} onClick={() => onChange({ ...NO_FILTERS, campaign: filters.campaign })}>Clear all</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** What is narrowing the list right now. Each chip removes itself. */
export function FilterChips({ rows, filters, onChange }: { rows: DeliverableRow[]; filters: Filters; onChange: (f: Filters) => void }) {
  const fields = useOptions(rows);
  const active = (Object.keys(fields) as Field[]).filter((k) => filters[k]);
  if (!active.length) return null;
  return (
    <div className="ui-chips">
      {active.map((k) => {
        const label = fields[k].options.find(([v]) => v === filters[k])?.[1] ?? filters[k];
        return (
          <button key={k} type="button" className="ui-chip" onClick={() => onChange({ ...filters, [k]: "" })} aria-label={`Remove filter ${fields[k].label}: ${label}`}>
            <em>{fields[k].label}</em>{label}<Icon name="close" size={12} />
          </button>
        );
      })}
      {active.length > 1 && <button type="button" className="ui-link" onClick={() => onChange({ ...NO_FILTERS, campaign: filters.campaign })}>Clear filters</button>}
    </div>
  );
}
