"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { Icon } from "@/components/ui/Icon";
import { AGENCIES, lineType, NO_FILTERS, PAYMENT_LABEL, SORT_LABEL, TYPE_LABEL, type Filters, type Sort } from "@/lib/deliverable-view";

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

export function FilterMenu({ rows, filters, onChange, sort, onSort, hiddenCount, showHidden, onShowHidden }: {
  rows: DeliverableRow[];
  filters: Filters;
  onChange: (f: Filters) => void;
  sort: Sort;
  onSort: (s: Sort) => void;
  hiddenCount: number;
  showHidden: boolean;
  onShowHidden: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fields = useOptions(rows);
  const keys = Object.keys(fields) as Field[];
  const active = keys.filter((k) => filters[k]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <>
      <div className="ui-menu-wrap" ref={ref}>
        <button type="button" className="ui-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name="filter" />Filter{active.length > 0 && <b className="ui-count">{active.length}</b>}
        </button>
        {open && (
          <div className="ui-menu dl-filters" role="group" aria-label="Filters">
            <label className="ui-field dl-filters-wide"><span>Sort by</span>
              <select value={sort} onChange={(e) => onSort(e.target.value as Sort)}>
                {Object.entries(SORT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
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
              <button type="button" className="ui-btn ui-btn-quiet" disabled={!active.length} onClick={() => onChange(NO_FILTERS)}>Clear all</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={() => setOpen(false)}>Done</button>
            </div>
          </div>
        )}
      </div>
      {active.map((k) => {
        const label = fields[k].options.find(([v]) => v === filters[k])?.[1] ?? filters[k];
        return (
          <button key={k} type="button" className="ui-chip" onClick={() => onChange({ ...filters, [k]: "" })} aria-label={`Remove filter ${fields[k].label}: ${label}`}>
            {k === "payment" ? `Payment: ${label}` : label}<Icon name="close" size={13} />
          </button>
        );
      })}
    </>
  );
}
