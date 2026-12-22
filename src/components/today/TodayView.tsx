"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { BrandMark, campaignFacts, Progress, Tags } from "@/components/deliverables/CampaignParts";
import { DeliverablePanel } from "@/components/deliverables/DeliverablePanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { usePermission } from "@/hooks/use-permission";
import { dateStr, formatDay, goLives, inTab, pendingLines } from "@/lib/deliverable-view";
import { useDeliverables } from "@/lib/deliverables-client";
import { useKanbanStore } from "@/store/kanban-store";
import { PriorityVideos } from "./PriorityVideos";
import { Reels } from "./Reels";

const SHORT = 5;

function CampaignList({ id, title, rows, late, empty, onOpen }: {
  id: string; title: string; rows: DeliverableRow[]; late?: boolean; empty?: string; onOpen: (id: string) => void;
}) {
  const [allShown, setAllShown] = useState(false);
  return (
    <section className="ui-card" id={id}>
      <h2>{title}{rows.length > 0 && <span className="ui-count">{rows.length}</span>}</h2>
      <ul>
        {(allShown ? rows : rows.slice(0, SHORT)).map((r) => {
          const left = pendingLines(r), { done, total } = campaignFacts(r);
          return (
            <li key={r.id}>
              <button type="button" className="td-campaign" onClick={() => onOpen(r.id)}>
                <time data-late={late || undefined}>{formatDay(r.goLiveDate!)}</time>
                <BrandMark brand={r.brand} />
                <span><strong>{r.brand}</strong><small>{left.length ? left.map((d) => d.label).join(", ") : "All done"}</small></span>
                <span className="dl-tags"><Tags row={r} /></span>
                <span className="dl-progress"><Progress done={done} total={total} /><span>{done}/{total}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      {!rows.length && <p className="ui-empty">{empty}</p>}
      {rows.length > SHORT && <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setAllShown((v) => !v)}>{allShown ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}

/** Project cards due in the next week. Nothing shows when none are. */
function CardsDue() {
  const { cards, columns } = useKanbanStore();
  const today = dateStr(), limit = dateStr(7);
  const due = Object.values(cards)
    .filter((c) => c.dueDate && c.dueDate >= today && c.dueDate <= limit && columns[c.columnId]?.title.toLowerCase() !== "published")
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  return due.length > 0 && (
    <section className="ui-card">
      <h2>Project cards due</h2>
      <ul>{due.map((c) => (
        <li key={c.id}>
          <Link className="td-campaign td-due" href={`/projects/${c.boardId}`}>
            <time>{formatDay(c.dueDate!)}</time><span><strong>{c.title}</strong><small>{columns[c.columnId]?.title}</small></span>
          </Link>
        </li>
      ))}</ul>
    </section>
  );
}

export function TodayView() {
  const { all, visible, ready, error } = useDeliverables();
  const deliverables = usePermission("deliverables");
  const [openId, setOpenId] = useState<string | null>(null);
  const { late, upcoming } = useMemo(() => goLives(visible), [visible]);
  const open = openId ? all.find((r) => r.id === openId) : undefined;
  const count = (tab: "active" | "awaiting") => visible.filter((r) => inTab(r, tab)).length;

  return (
    <div className="ui-page">
      <PageHeader title="Today" sub={new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} />
      {error && <p className="ui-error" role="alert">Couldn&apos;t refresh campaigns. {ready && "This is the last saved copy."}</p>}
      {ready && deliverables !== "none" && (
        <nav className="ui-overview td-totals" aria-label="Campaign totals">
          <Link href="/deliverables?tab=active" data-tone="progress"><span>Active campaigns</span><b>{count("active")}</b></Link>
          <Link href="/deliverables?tab=awaiting" data-tone="waiting"><span>Awaiting payment</span><b>{count("awaiting")}</b></Link>
          <a href="#going-live"><span>Going live soon</span><b>{upcoming.length}</b></a>
          <a href={late.length ? "#late" : "#going-live"} data-tone={late.length ? "late" : undefined}><span>Past go-live</span><b>{late.length}</b></a>
        </nav>
      )}
      <div className="td-grid">
        <div>
          {!ready && !error && <div className="ui-skeleton" aria-label="Loading campaigns">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>}
          {ready && <CampaignList id="going-live" title="Going live in the next 30 days" rows={upcoming} empty="No go-live dates coming up." onOpen={setOpenId} />}
          {ready && late.length > 0 && <CampaignList id="late" title="Past go-live, not finished" rows={late} late onOpen={setOpenId} />}
        </div>
        <div>
          <Reels />
          <PriorityVideos />
          <CardsDue />
        </div>
      </div>
      {open && <DeliverablePanel key={open.id} row={open} onClose={() => setOpenId(null)} readOnly={deliverables !== "edit"} />}
    </div>
  );
}
