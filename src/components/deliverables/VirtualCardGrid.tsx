"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DeliverableRow } from "@/app/api/deliverables/route";

export type View = "list" | "cards";
const CARD_MIN = 290, CARD_GAP = 16;
const scroller = () => document.getElementById("content");

/** Draws only the campaigns near the screen, however many there are. */
export function VirtualCardGrid({ items, view, renderCard }: {
  items: DeliverableRow[];
  view: View;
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

  const columns = view === "list" ? 1 : Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN + CARD_GAP)));
  const virtualizer = useVirtualizer({
    count: Math.ceil(items.length / columns),
    getScrollElement: scroller,
    estimateSize: () => (view === "list" ? 61 : 292),
    gap: view === "list" ? 0 : CARD_GAP,
    overscan: view === "list" ? 6 : 2,
    scrollMargin: offset,
    getItemKey: (i) => `${view}-${columns}-${items[i * columns]?.id}`,
  });

  return (
    <div ref={listRef} className="dl-list" data-view={view} style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((line) => (
        <div key={line.key} ref={virtualizer.measureElement} data-index={line.index} className="dl-line"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, transform: `translateY(${line.start - offset}px)` }}>
          {items.slice(line.index * columns, (line.index + 1) * columns).map(renderCard)}
        </div>
      ))}
    </div>
  );
}
