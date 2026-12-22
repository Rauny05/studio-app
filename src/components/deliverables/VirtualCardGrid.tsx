"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DeliverableRow } from "@/app/api/deliverables/route";

/** Mirrors the .dl2-grid column rules in global.css. */
function useColumns(view: "grid" | "list", cols: number) {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1440 : window.innerWidth));
  useLayoutEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  if (view === "list" || width <= 640) return 1;
  return width <= 1100 ? 2 : cols;
}

/** Draws only the rows of cards near the screen, however many cards there are. */
export function VirtualCardGrid({ items, view, cols, scrollRef, renderCard }: {
  items: DeliverableRow[];
  view: "grid" | "list";
  cols: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  renderCard: (row: DeliverableRow) => ReactNode;
}) {
  const columns = useColumns(view, cols);
  const listRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  // Distance from the top of the scroll area to the first card. It changes when
  // the filters above wrap or gain a chip.
  useLayoutEffect(() => {
    const list = listRef.current, scroller = scrollRef.current;
    if (!list || !scroller) return;
    const measure = () => setOffset(
      Math.round(list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop),
    );
    measure();
    const observer = new ResizeObserver(measure);
    Array.from(scroller.children).forEach((el) => { if (el !== list) observer.observe(el); });
    return () => observer.disconnect();
  }, [scrollRef]);

  const virtualizer = useVirtualizer({
    count: Math.ceil(items.length / columns),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (view === "list" ? 92 : 486),
    gap: view === "list" ? 8 : columns >= 6 ? 16 : columns === 5 ? 20 : 28,
    overscan: view === "list" ? 4 : 1,
    scrollMargin: offset,
    getItemKey: (index) => `${view}-${columns}-${items[index * columns]?.id}`,
  });

  return (
    <div ref={listRef} style={{ position: "relative", height: virtualizer.getTotalSize(), flexShrink: 0 }}>
      {virtualizer.getVirtualItems().map((line) => (
        <div
          key={line.key}
          ref={virtualizer.measureElement}
          data-index={line.index}
          className="dl2-grid"
          data-view={view}
          data-cols={cols}
          style={{
            "--dl-cols": cols,
            position: "absolute", top: 0, left: 0, width: "100%",
            transform: `translateY(${line.start - offset}px)`,
          } as CSSProperties}
        >
          {items.slice(line.index * columns, (line.index + 1) * columns).map(renderCard)}
        </div>
      ))}
    </div>
  );
}
