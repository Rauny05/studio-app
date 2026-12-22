"use client";

/**
 * One shared copy of the deliverables for every screen. Shows the last saved
 * copy straight away, then refreshes; checks again every 30s while the tab is
 * visible and something on screen uses it.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { applyRowEdit, mergeAll } from "@/lib/deliverable-merge";

const SNAPSHOT_KEY = "studio-deliverables-v1";
const POLL_MS = 30_000;
const ENDPOINT = "/api/deliverables/state";

interface Data {
  rows: DeliverableRow[];
  overrides: Record<string, DeliverableRow>;
  localRows: DeliverableRow[];
  hidden: string[];
  version: string;
}

interface State extends Data {
  /** True once there is something to show, from the saved copy or the server. */
  ready: boolean;
  syncing: boolean;
  error: "sheet_private" | "failed" | null;
  /** When the server last answered. Null while only the saved copy is showing. */
  lastFetched: number | null;
}

const EMPTY: State = {
  rows: [], overrides: {}, localRows: [], hidden: [], version: "",
  ready: false, syncing: false, error: null, lastFetched: null,
};

let state = EMPTY;
let users = 0;
let timer: ReturnType<typeof setInterval> | null = null;
/** Goes up on every local change, so an answer requested before it is thrown away. */
let edits = 0;
let saving = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function saveSnapshot() {
  const { rows, overrides, localRows, hidden, version } = state;
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ rows, overrides, localRows, hidden, version })); }
  catch { /* storage full or blocked: the next visit just loads normally */ }
}

function loadSnapshot() {
  try {
    const saved = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "null") as Data | null;
    if (saved && Array.isArray(saved.rows) && saved.overrides) set({ ...saved, ready: true });
  } catch { /* unreadable copy: load normally */ }
}

/** Called on sign-in and sign-out so the next person never sees this copy. */
export function clearDeliverablesSnapshot() {
  try { localStorage.removeItem(SNAPSHOT_KEY); } catch { /* storage blocked */ }
}

export async function refreshDeliverables({ fresh = false } = {}) {
  if (state.syncing && !fresh) return;
  const startedAt = edits;
  set({ syncing: true });
  try {
    const query = new URLSearchParams();
    if (state.version) query.set("v", state.version);
    if (fresh) query.set("fresh", "1");
    const res = await fetch(`${ENDPOINT}?${query}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      set({ syncing: false, error: json.error === "sheet_private" ? "sheet_private" : "failed" });
      return;
    }
    const done = { syncing: false, error: null, ready: true, lastFetched: Date.now() };
    if (json.unchanged || saving > 0 || edits !== startedAt) { set(done); return; }
    set({ ...(json as Data), ...done });
    saveSnapshot();
  } catch {
    set({ syncing: false, error: "failed" });
  }
}

/** Saves go out one at a time, so a slow first save can't land on top of a later one. */
let queue: Promise<unknown> = Promise.resolve();

async function mutate<T extends Partial<Data>>(body: object, optimistic: Partial<Data>, undo: () => Partial<Data>, apply: (json: any) => T) { // eslint-disable-line @typescript-eslint/no-explicit-any
  edits++; saving++;
  set(optimistic);
  try {
    const request = queue.then(() => fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }));
    queue = request.catch(() => undefined);
    const res = await request;
    if (!res.ok) throw new Error(`Save failed: ${res.status}`);
    const json = await res.json();
    // With another save waiting, this answer doesn't include it yet: keep what's on screen.
    // The version no longer matches this data, so the next check fetches in full.
    set({ ...(saving === 1 ? apply(json) : {}), version: "" });
    saveSnapshot();
  } catch (err) {
    set(undo());
    throw err;
  } finally {
    edits++; saving--;
  }
}

/** Saves one card. `base` is the card as it was opened; only the differences are sent on to storage. */
export function saveDeliverable(base: DeliverableRow, row: DeliverableRow) {
  const before = state.overrides[row.id];
  return mutate(
    { action: "save", base, row },
    { overrides: { ...state.overrides, [row.id]: applyRowEdit(before ?? base, base, row) } },
    () => {
      const overrides = { ...state.overrides };
      if (before) overrides[row.id] = before; else delete overrides[row.id];
      return { overrides };
    },
    (json) => ({ overrides: { ...state.overrides, [row.id]: json.override } }),
  );
}

export function setDeliverableHidden(id: string, hidden: boolean) {
  const flip = (hide: boolean) => ({
    hidden: hide ? Array.from(new Set([...state.hidden, id])) : state.hidden.filter((x) => x !== id),
  });
  return mutate({ action: "hide", id, hidden }, flip(hidden), () => flip(!hidden), (json) => ({ hidden: json.hidden }));
}

export function createDeliverable(row: DeliverableRow) {
  return mutate(
    { action: "create", row },
    { localRows: [row, ...state.localRows] },
    () => ({ localRows: state.localRows.filter((r) => r.id !== row.id) }),
    (json) => ({ localRows: json.localRows }),
  );
}

export function deleteDeliverable(id: string) {
  const before = state.localRows;
  return mutate(
    { action: "delete", id },
    { localRows: before.filter((r) => r.id !== id) },
    () => ({ localRows: before }),
    (json) => ({ localRows: json.localRows }),
  );
}

function onVisible() {
  if (document.visibilityState !== "visible") return;
  if (Date.now() - (state.lastFetched ?? 0) > 10_000) void refreshDeliverables();
}

function start() {
  if (users++ > 0) return;
  if (!state.ready) loadSnapshot();
  if (Date.now() - (state.lastFetched ?? 0) > 10_000) void refreshDeliverables();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void refreshDeliverables();
  }, POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
}

function stop() {
  if (--users > 0) return;
  if (timer) clearInterval(timer);
  document.removeEventListener("visibilitychange", onVisible);
}

// Dashboard mounts two readers; merge ~400 cards once for both.
let merged: { key: unknown[]; all: DeliverableRow[] } | null = null;
function getMerged(s: State): DeliverableRow[] {
  const key = [s.rows, s.overrides, s.localRows];
  if (!merged || key.some((k, i) => k !== merged!.key[i])) merged = { key, all: mergeAll(s.rows, s.overrides, s.localRows) };
  return merged.all;
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useDeliverables() {
  const s = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  useEffect(() => { start(); return stop; }, []);

  const all = getMerged(s);
  const visible = useMemo(() => {
    const hidden = new Set(s.hidden);
    return hidden.size ? all.filter((r) => !hidden.has(r.id)) : all;
  }, [all, s.hidden]);

  return { ...s, all, visible };
}
