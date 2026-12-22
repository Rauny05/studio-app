"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";

export interface ReelEntry {
  id: string;
  name: string;
}

export type ReelsData = Record<string, ReelEntry[]>;

const KEY = "studio-daily-reels";
const EMPTY: ReelsData = {};

let reels: ReelsData = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

/** One shared copy for every component. CloudSync does all the talking to the server. */
export const reelsStore = {
  load() {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try { reels = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { reels = EMPTY; }
    listeners.forEach((l) => l());
  },
  get: () => reels,
  set(next: ReelsData) {
    loaded = true;
    reels = next;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

function updateDay(date: string, change: (day: ReelEntry[]) => ReelEntry[]) {
  const all = reelsStore.get();
  reelsStore.set({ ...all, [date]: change(all[date] ?? []) });
}

const addReel = (date: string, name: string) =>
  updateDay(date, (day) => [...day, { id: crypto.randomUUID(), name: name.trim() }]);

const removeReel = (date: string, id: string) =>
  updateDay(date, (day) => day.filter((r) => r.id !== id));

const renameReel = (date: string, id: string, name: string) =>
  updateDay(date, (day) => day.map((r) => (r.id === id ? { ...r, name: name.trim() || r.name } : r)));

export function useReelsStore() {
  const all = useSyncExternalStore(reelsStore.subscribe, reelsStore.get, () => EMPTY);
  useEffect(() => reelsStore.load(), []);
  const getReels = useCallback((date: string) => all[date] ?? [], [all]);
  const getAllReels = useCallback(() => all, [all]);
  return { reels: all, addReel, removeReel, renameReel, getReels, getAllReels };
}
