"use client";

/** Invisible component that keeps the local stores and the cloud in step. */
import { useEffect } from "react";
import { useKanbanStore } from "@/store/kanban-store";
import { useTodoStore } from "@/store/todo-store";
import { usePriorityVideosStore } from "@/store/priority-videos-store";
import { useCashStore } from "@/store/cash-store";
import { reelsStore, type ReelsData } from "@/lib/reels-store";
import { createStoreSync, type Channel, type Transport } from "@/lib/store-sync";

const POLL_MS = 30_000;
/** Browsers refuse larger bodies on requests that outlive the page. */
const KEEPALIVE_LIMIT = 60_000;

type Kanban = Pick<ReturnType<typeof useKanbanStore.getState>, "boards" | "columns" | "cards">;
type Todos = Pick<ReturnType<typeof useTodoStore.getState>, "todos">;
type Videos = Pick<ReturnType<typeof usePriorityVideosStore.getState>, "videos">;
type Cash = Pick<ReturnType<typeof useCashStore.getState>, "transactions" | "categories">;

const CHANNELS: Channel[] = [
  {
    key: "kanban",
    read: () => { const { boards, columns, cards } = useKanbanStore.getState(); return { boards, columns, cards }; },
    apply: (data) => {
      const { boards, columns, cards } = data as Kanban;
      if (boards && columns && cards) useKanbanStore.setState({ boards, columns, cards });
    },
    subscribe: (l) => useKanbanStore.subscribe(l),
    isEmpty: (data) => !(data as Kanban).boards.length && !Object.keys((data as Kanban).cards).length,
  },
  {
    key: "todos",
    read: () => ({ todos: useTodoStore.getState().todos }),
    apply: (data) => { const { todos } = data as Todos; if (todos) useTodoStore.setState({ todos }); },
    subscribe: (l) => useTodoStore.subscribe(l),
  },
  {
    key: "reels",
    read: () => reelsStore.get(),
    apply: (data) => reelsStore.set(data as ReelsData),
    subscribe: reelsStore.subscribe,
  },
  {
    key: "priority-videos",
    read: () => ({ videos: usePriorityVideosStore.getState().videos }),
    apply: (data) => { const { videos } = data as Videos; if (videos) usePriorityVideosStore.setState({ videos }); },
    subscribe: (l) => usePriorityVideosStore.subscribe(l),
  },
  {
    key: "cash",
    read: () => { const { transactions, categories } = useCashStore.getState(); return { transactions, categories }; },
    apply: (data) => {
      const { transactions, categories } = data as Cash;
      if (transactions) useCashStore.setState({ transactions, categories: categories ?? [] });
    },
    subscribe: (l) => useCashStore.subscribe(l),
    isEmpty: (data) => !(data as Cash).transactions.length,
  },
];

const transport: Transport = {
  async pull(known) {
    const res = await fetch(`/api/sync/all?${new URLSearchParams(known)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
    return (await res.json()).stores;
  },
  async push(key, data, baseVersion, leaving) {
    const body = JSON.stringify(data);
    const res = await fetch(`/api/sync/${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Base-Version": baseVersion },
      body,
      keepalive: leaving && body.length < KEEPALIVE_LIMIT,
    });
    if (res.status === 409) return { conflict: await res.json() };
    if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
    return { updatedAt: (await res.json()).updatedAt };
  },
};

export function CloudSync({ only }: { only?: string }) {
  useEffect(() => {
    // Show what this device has first; the cloud copy follows.
    useKanbanStore.persist.rehydrate();
    useTodoStore.persist.rehydrate();
    usePriorityVideosStore.persist.rehydrate();
    useCashStore.persist.rehydrate();
    reelsStore.load();

    const sync = createStoreSync(CHANNELS.filter((c) => !only || c.key === only), transport);
    const tick = () => { sync.tick().catch(() => { /* offline or signed out: tries again next time */ }); };
    tick();

    const timer = setInterval(() => { if (document.visibilityState === "visible") tick(); }, POLL_MS);
    const onVisibility = () => { if (document.visibilityState === "visible") tick(); else sync.flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", sync.flush);

    return () => {
      sync.flush();
      sync.stop();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", sync.flush);
    };
  }, [only]);

  return null;
}
