"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DeliverableRow } from "@/app/api/deliverables/route";

export type View = "list" | "cards";
export type Density = "comfortable" | "compact";
/** Narrowest a card may get, the gap between cards, and a first guess at heights. Real heights are measured. */
const SIZES = {
  comfortable: { min: 296, gap: 16, card: 262, row: 60 },
  compact: { min: 250, gap: 14, card: 214, row: 44 },
};
const scroller = () => document.getElementById("content");

/** Draws only the campaigns near the screen, however many there are. */
export function VirtualCardGrid({ items, view, density, renderCard }: {
  items: DeliverableRow[];
  view: View;
  density: Density;
  renderCard: (row: DeliverableRow) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [width, setWidth] = useState(0);

  // How far down the page the first campaign sits. It moves when the filters above wrap.
  useLayoutEffect(() => {
    const list = listRef.current, scroll = scroller();
    if (!list || !scroll) return;
    const measure = () => {
      setOffset(Math.round(list.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop));
      setWidth(list.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of Array.from(list.parentElement?.children ?? [])) if (el !== list) observer.observe(el);
    if (list.parentElement) observer.observe(list.parentElement);
    return () => observer.disconnect();
  }, []);

  const size = SIZES[density];
  const columns = view === "list" ? 1 : Math.max(1, Math.floor((width + size.gap) / (size.min + size.gap)));
  const virtualizer = useVirtualizer({
    count: Math.ceil(items.length / columns),
    getScrollElement: scroller,
    estimateSize: () => (view === "list" ? size.row : size.card),
    gap: view === "list" ? 0 : size.gap,
    overscan: view === "list" ? 6 : 2,
    scrollMargin: offset,
    getItemKey: (i) => `${view}-${density}-${columns}-${items[i * columns]?.id}`,
  });

  return (
    <div ref={listRef} className="dl-list" data-view={view} data-density={density} style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((line) => (
        <div key={line.key} ref={virtualizer.measureElement} data-index={line.index} className="dl-line"
          style={{ gap: size.gap, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, transform: `translateY(${line.start - offset}px)` }}>
          {items.slice(line.index * columns, (line.index + 1) * columns).map(renderCard)}
        </div>
      ))}
    </div>
  );
}
