"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Overview, PageHeader, type Tone } from "@/components/ui/PageHeader";
import { usePermission } from "@/hooks/use-permission";
import { applyFilters, dateStr, inTab, NO_FILTERS, paymentSummary, SORT_LABEL, sortRows, type Filters, type Sort, type Tab } from "@/lib/deliverable-view";
import { refreshDeliverables, useDeliverables } from "@/lib/deliverables-client";
import { MASTER_SHEET_URL } from "@/lib/sheet-config";
import { DeliverableCard, DeliverableListRow } from "./DeliverableCard";
import { CopyButton, DeliverablePanel } from "./DeliverablePanel";
import { FilterChips, FilterMenu } from "./FilterMenu";
import { NewCampaign } from "./NewCampaign";
import { VirtualCardGrid, type Density, type View } from "./VirtualCardGrid";

const TABS: { key: Tab; label: string; tone?: Tone }[] = [
  { key: "all", label: "All campaigns" }, { key: "active", label: "Active", tone: "progress" },
  { key: "awaiting", label: "Awaiting payment", tone: "waiting" }, { key: "done", label: "Completed", tone: "done" },
];
const VIEW_KEY = "dl-view", DENSITY_KEY = "dl-density";
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

export function DeliverablesView() {
  const { all, visible, hidden, ready, syncing, error, lastFetched } = useDeliverables();
  const canEdit = usePermission("deliverables") === "edit";
  const router = useRouter();
  const params = useSearchParams();
  const tabParam = params.get("tab");
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t.key === tabParam)?.key ?? "all");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>("sheet");
  const [showHidden, setShowHidden] = useState(false);
  const [view, setView] = useState<View>("cards");
  const [density, setDensity] = useState<Density>("comfortable");
  const [openId, setOpenId] = useState<string | null>(params.get("open"));
  const [creating, setCreating] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Links from search and notifications: /deliverables?open=<id>
  const linked = params.get("open");
  useEffect(() => { if (linked) setOpenId(linked); }, [linked]);
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === "list") setView("list");
      if (localStorage.getItem(DENSITY_KEY) === "compact") setDensity("compact");
    } catch { /* storage blocked */ }
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "f" && !document.querySelector("dialog[open]")) { e.preventDefault(); searchRef.current?.select(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const query = useDeferredValue(search);
  const rows = showHidden ? all : visible;
  const hiddenIds = useMemo(() => new Set(hidden), [hidden]);
  const either = useMemo(() => sortRows(applyFilters(rows, { ...filters, campaign: "" }, query), sort, dateStr()), [rows, filters, query, sort]);
  const matching = useMemo(() => (filters.campaign ? either.filter((r) => r.campaignStatus === filters.campaign) : either), [either, filters.campaign]);
  const states = useMemo(() => (["open", "closed"] as const).map((key) => ({
    key, count: either.filter((r) => inTab(r, tab) && r.campaignStatus === key).length,
  })), [either, tab]);
  const shown = useMemo(() => matching.filter((r) => inTab(r, tab)), [matching, tab]);
  const tabs = useMemo(() => TABS.map((t) => ({ ...t, count: matching.filter((r) => inTab(r, t.key)).length })), [matching]);
  // A hidden or freshly completed card can still be open, whatever the filters say.
  const openRow = openId ? all.find((r) => r.id === openId) : undefined;

  const open = useCallback((id: string) => setOpenId(id), []);
  const close = () => { setOpenId(null); if (linked) router.replace("/deliverables", { scroll: false }); };
  const pickView = (next: View) => { setView(next); remember(VIEW_KEY, next); };
  const compact = density === "compact";
  const pickDensity = () => { const next = compact ? "comfortable" : "compact"; setDensity(next); remember(DENSITY_KEY, next); };

  const Item = view === "list" ? DeliverableListRow : DeliverableCard;
  const elsewhere = matching.length - shown.length;
  const narrowed = !!search.trim() || Object.values(filters).some(Boolean);

  return (
    <div className="ui-page">
      <PageHeader title="Deliverables" sub={
        lastFetched ? `Up to date at ${new Date(lastFetched).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ready ? "Showing your last saved copy" : "Loading from the sheet"
      }>
        {tab === "awaiting" && shown.length > 0 && <CopyButton text={paymentSummary(shown)} label="Copy list" />}
        <button type="button" className="ui-btn" disabled={syncing} onClick={() => refreshDeliverables({ fresh: true })}><Icon name="refresh" />{syncing ? "Refreshing…" : "Refresh"}</button>
        {canEdit && <button type="button" className="ui-btn ui-btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />New campaign</button>}
      </PageHeader>

      {error && (
        <p className="ui-error" role="alert">
          {error === "sheet_private"
            ? <>The app can&apos;t read the Google Sheet. Set it to “Anyone with the link can view”, then refresh. <a href={MASTER_SHEET_URL} target="_blank" rel="noopener noreferrer">Open the sheet</a></>
            : `Couldn't refresh. ${ready ? "This is the last saved copy." : "Check your connection and try again."}`}
        </p>
      )}

      <Overview label="Show campaigns" value={tab} onChange={setTab} items={ready ? tabs : TABS} />

      <div className="dl-tools">
        <label className="ui-search-field">
          <Icon name="search" />
          <input ref={searchRef} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Brand, PN number, contact or note" aria-label="Search campaigns" />
        </label>
        <div className="ui-segment dl-states" role="group" aria-label="Campaign open or closed">
          {states.map(({ key, count }) => (
            <button key={key} type="button" data-state={key} aria-pressed={filters.campaign === key}
              onClick={() => setFilters({ ...filters, campaign: filters.campaign === key ? "" : key })}>
              {key === "open" ? "Open" : "Closed"}{ready && <span>{count}</span>}
            </button>
          ))}
        </div>
        <FilterMenu rows={rows} filters={filters} onChange={setFilters}
          hiddenCount={hidden.length} showHidden={showHidden} onShowHidden={setShowHidden} />
        <select className="ui-select dl-sort" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {Object.entries(SORT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button type="button" className="ui-icon-btn dl-density" aria-pressed={compact} onClick={pickDensity} aria-label="Compact" title={compact ? "Switch to comfortable spacing" : "Switch to compact spacing"}><Icon name="density" /></button>
        <div className="ui-segment dl-layout" role="group" aria-label="Layout">
          <button type="button" aria-pressed={view === "list"} onClick={() => pickView("list")} aria-label="List" title="List"><Icon name="rows" /></button>
          <button type="button" aria-pressed={view === "cards"} onClick={() => pickView("cards")} aria-label="Cards" title="Cards"><Icon name="cards" /></button>
        </div>
      </div>

      <FilterChips rows={rows} filters={filters} onChange={setFilters} />

      {view === "list" && shown.length > 0 && (
        <div className="dl-head" aria-hidden="true"><span>Campaign</span><span>PN number</span><span>Contact</span><span>Progress</span><span>Status</span><span>Goes live</span><span>Payment</span></div>
      )}
      {!ready && !error ? (
        <div className={view === "list" ? "ui-skeleton" : "dl-skeleton"} aria-label="Loading campaigns">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>
      ) : shown.length ? (
        <VirtualCardGrid items={shown} view={view} density={density}
          renderCard={(r) => <Item key={r.id} row={r} hidden={hiddenIds.has(r.id)} selected={r.id === openId} canEdit={canEdit} onOpen={open} />} />
      ) : ready && (
        <div className="ui-empty">
          <p>{narrowed ? "Nothing here matches." : "No campaigns here."}</p>
          {elsewhere > 0 && <button type="button" className="ui-btn" onClick={() => setTab("all")}>Show {elsewhere} in other tabs</button>}
          {narrowed && <button type="button" className="ui-btn ui-btn-quiet" onClick={() => { setSearch(""); setFilters(NO_FILTERS); }}>Clear search and filters</button>}
        </div>
      )}

      {openRow && <DeliverablePanel key={openRow.id} row={openRow} onClose={close} readOnly={!canEdit} />}
      {creating && <NewCampaign rows={all} onClose={(id) => { setCreating(false); if (id) setOpenId(id); }} />}
    </div>
  );
}
