"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { dateStr, formatDay } from "@/lib/deliverable-view";
import { useReelsStore, type ReelEntry } from "@/lib/reels-store";

function Reel({ date, reel }: { date: string; reel: ReelEntry }) {
  const { removeReel, renameReel } = useReelsStore();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft?.trim()) renameReel(date, reel.id, draft); setDraft(null); };
  return (
    <li className="td-item">
      {draft === null
        ? <span className="td-item-text">{reel.name}</span>
        : <input className="ui-input" autoFocus aria-label="Reel name" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setDraft(null); }} />}
      <button type="button" className="ui-icon-btn" aria-label={`Rename ${reel.name}`} onClick={() => setDraft(reel.name)}><Icon name="edit" /></button>
      <button type="button" className="ui-icon-btn" aria-label={`Remove ${reel.name}`} onClick={() => removeReel(date, reel.id)}><Icon name="trash" /></button>
    </li>
  );
}

/** Today and tomorrow always show; later days show once something is planned. */
export function Reels() {
  const { reels, addReel } = useReelsStore();
  const today = dateStr();
  const [name, setName] = useState("");
  const [date, setDate] = useState(today);
  const days = Array.from(new Set([today, dateStr(1), ...Object.keys(reels).filter((d) => d > today && reels[d].length)])).sort();

  return (
    <section className="ui-card">
      <h2>Reels</h2>
      {days.map((d) => (
        <div key={d} className="td-day">
          <h3>{formatDay(d)}</h3>
          <ul>
            {(reels[d] ?? []).map((r) => <Reel key={r.id} date={d} reel={r} />)}
            {!reels[d]?.length && <li className="td-none">Nothing planned</li>}
          </ul>
        </div>
      ))}
      <form className="td-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { addReel(date, name); setName(""); } }}>
        <input className="ui-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a reel" aria-label="Reel name" />
        <input className="ui-input" type="date" required min={today} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Reel date" />
        <button type="submit" className="ui-btn" disabled={!name.trim()}>Add</button>
      </form>
    </section>
  );
}
