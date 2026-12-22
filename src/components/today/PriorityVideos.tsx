"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { PLATFORMS, usePriorityVideosStore, type Platform, type PriorityVideo, type VideoPriority } from "@/store/priority-videos-store";

const LEVELS: [VideoPriority, string][] = [[1, "Urgent"], [2, "High"], [3, "Normal"]];

function VideoDialog({ video, onClose }: { video?: PriorityVideo; onClose: () => void }) {
  const { addVideo, updateVideo, deleteVideo } = usePriorityVideosStore();
  const [form, setForm] = useState({
    title: video?.title ?? "", priority: video?.priority ?? (2 as VideoPriority), platform: video?.platform ?? ("" as Platform | ""), notes: video?.notes ?? "",
  });
  return (
    <Dialog label={video ? "Edit video" : "Add a video"} onClose={onClose} footer={
      <>
        {video ? <button type="button" className="ui-btn ui-btn-quiet" onClick={() => { deleteVideo(video.id); onClose(); }}><Icon name="trash" />Delete</button> : <span />}
        <button type="submit" form="video-form" className="ui-btn ui-btn-primary" disabled={!form.title.trim()}>{video ? "Save" : "Add video"}</button>
      </>
    }>
      <form id="video-form" className="ui-form" onSubmit={(e) => {
        e.preventDefault();
        const data = { ...form, title: form.title.trim(), notes: form.notes.trim() };
        if (video) updateVideo(video.id, data); else addVideo(data);
        onClose();
      }}>
        <label className="ui-field"><span>Title</span><input autoFocus required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
        <div className="ui-field-pair">
          <label className="ui-field"><span>Priority</span>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) as VideoPriority })}>
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="ui-field"><span>Platform</span>
            <select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value as Platform | "" })}>
              <option value="">Any</option>
              {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
        </div>
        <label className="ui-field"><span>Notes</span><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
      </form>
    </Dialog>
  );
}

export function PriorityVideos() {
  const { videos, toggleDone, moveUp, moveDown } = usePriorityVideosStore();
  const [editing, setEditing] = useState<PriorityVideo | "new" | null>(null);
  const done = videos.filter((v) => v.completed);

  return (
    <section className="ui-card">
      <div className="ui-card-head">
        <h2>Priority videos</h2>
        <button type="button" className="ui-btn ui-btn-quiet" onClick={() => setEditing("new")}><Icon name="plus" />Add</button>
      </div>
      {LEVELS.map(([level, label]) => {
        const items = videos.filter((v) => !v.completed && v.priority === level);
        return items.length > 0 && (
          <div key={level} className="td-day">
            <h3>{label}</h3>
            <ul>
              {items.map((v, i) => (
                <li key={v.id} className="td-item">
                  <input type="checkbox" checked={false} onChange={() => toggleDone(v.id)} aria-label={`Mark ${v.title} done`} />
                  <button type="button" className="td-item-text" onClick={() => setEditing(v)}>
                    {v.title}{(v.platform || v.notes) && <small>{[v.platform, v.notes].filter(Boolean).join(" · ")}</small>}
                  </button>
                  {items.length > 1 && <>
                    <button type="button" className="ui-icon-btn" disabled={i === 0} aria-label={`Move ${v.title} up`} onClick={() => moveUp(v.id)}><Icon name="up" /></button>
                    <button type="button" className="ui-icon-btn" disabled={i === items.length - 1} aria-label={`Move ${v.title} down`} onClick={() => moveDown(v.id)}><Icon name="down" /></button>
                  </>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {videos.length === done.length && <p className="ui-empty">No videos queued.</p>}
      {done.length > 0 && (
        <details className="td-done">
          <summary>{done.length} done</summary>
          <ul>{done.map((v) => (
            <li key={v.id} className="td-item">
              <input type="checkbox" checked onChange={() => toggleDone(v.id)} aria-label={`Mark ${v.title} not done`} />
              <button type="button" className="td-item-text" onClick={() => setEditing(v)}>{v.title}</button>
            </li>
          ))}</ul>
        </details>
      )}
      {editing && <VideoDialog video={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
