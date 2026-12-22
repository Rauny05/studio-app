"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { canSee, NAV, SETTINGS } from "@/components/layout/nav";
import { useDeliverables } from "@/lib/deliverables-client";
import { rowMatches } from "@/lib/deliverable-view";
import { useKanbanStore } from "@/store/kanban-store";
import { useUIStore } from "@/store/ui-store";

interface Result { key: string; icon: IconName; title: string; meta: string; go: () => void }

function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { data: session } = useSession();
  const { all } = useDeliverables();
  const { cards, columns, boards, openCard } = useKanbanStore();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase();
    const open = (href: string) => () => { onClose(); router.push(href); };
    const pages = [...NAV, SETTINGS]
      .filter((n) => canSee(n, session?.user) && n.label.toLowerCase().includes(q))
      .map((n) => ({ key: n.href, icon: n.icon, title: n.label, meta: "Page", go: open(n.href) }));
    if (!q) return pages;
    const campaigns = all.filter((r) => rowMatches(r, q)).slice(0, 8).map((r) => ({
      key: `d-${r.id}`, icon: "deliverables" as const, title: r.brand,
      meta: [r.pnNo.toUpperCase(), r.pocName].filter(Boolean).join(" · "),
      go: open(`/deliverables?open=${encodeURIComponent(r.id)}`),
    }));
    const projectCards = Object.values(cards)
      .filter((c) => `${c.title} ${c.description} ${c.tags.map((t) => t.label).join(" ")}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((c) => ({
        key: `c-${c.id}`, icon: "scripts" as const, title: c.title,
        meta: [boards.find((b) => b.id === c.boardId)?.title, columns[c.columnId]?.title].filter(Boolean).join(" · "),
        go: () => { openCard(c.id); open(`/projects/${c.boardId}`)(); },
      }));
    return [...campaigns, ...projectCards, ...pages];
  }, [query, all, cards, columns, boards, openCard, session, router, onClose]);

  useEffect(() => { document.getElementById(`search-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  return (
    <div className="ui-search-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ui-search" role="dialog" aria-modal="true" aria-label="Search">
        <label className="ui-search-input">
          <Icon name="search" size={18} />
          <input
            autoFocus value={query} placeholder="Brand, PN number, contact or page"
            role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={`search-${active}`} aria-label="Search"
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "Enter") results[active]?.go();
              else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            }}
          />
          <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Close search"><Icon name="close" /></button>
        </label>
        <div id="search-results" role="listbox" className="ui-search-results">
          {results.map((r, i) => (
            <button key={r.key} id={`search-${i}`} type="button" role="option" aria-selected={i === active} tabIndex={-1}
              onPointerMove={() => setActive(i)} onClick={r.go}>
              <Icon name={r.icon} /><span>{r.title}</span><small>{r.meta}</small>
            </button>
          ))}
          {!results.length && <p className="ui-empty">Nothing matches “{query.trim()}”.</p>}
        </div>
      </div>
    </div>
  );
}

/** One search for campaigns, project cards and pages. Opens with ⌘K or Ctrl K. */
export function Search() {
  const { searchOpen, setSearchOpen } = useUIStore();
  return searchOpen ? <SearchDialog onClose={() => setSearchOpen(false)} /> : null;
}
