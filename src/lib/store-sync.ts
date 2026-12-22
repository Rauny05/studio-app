/**
 * Keeps local stores and the cloud in step.
 *
 * Rules that protect people's work:
 *  - Nothing is pushed until the cloud copy has been read successfully once. A
 *    failed or refused read is not the same as an empty cloud.
 *  - A store with unsent changes is never overwritten by a refresh.
 *  - A failed push stays pending and is retried on the next tick.
 *  - If someone else saved first, both sets of changes are merged.
 */
type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const hasIds = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every((x) => isObject(x) && typeof x.id === "string");

/**
 * Three-way merge: `base` is what both sides started from. A change made on
 * only one side is kept. If both changed the same field, `mine` wins.
 */
export function merge3(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (equal(mine, base)) return theirs;
  if (equal(theirs, base) || equal(mine, theirs)) return mine;

  if (hasIds(mine) && hasIds(theirs)) {
    const index = (list: unknown) => Object.fromEntries((hasIds(list) ? list : []).map((x) => [x.id, x]));
    const merged = merge3(index(base), index(mine), index(theirs)) as Json;
    const order = Array.from(new Set([...mine, ...theirs].map((x) => x.id)));
    return order.filter((id) => id in merged).map((id) => merged[id]);
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const was = Array.isArray(base) ? base : [];
    const kept = mine.filter((x) => theirs.includes(x) || !was.includes(x));
    return [...kept, ...theirs.filter((x) => !was.includes(x) && !kept.includes(x))];
  }
  if (isObject(mine) && isObject(theirs)) {
    const was = isObject(base) ? base : {};
    const out: Json = {};
    for (const key of Array.from(new Set([...Object.keys(theirs), ...Object.keys(mine)]))) {
      const value = merge3(was[key], mine[key], theirs[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  return mine;
}

export interface Channel {
  key: string;
  read: () => unknown;
  apply: (data: unknown) => void;
  subscribe: (listener: () => void) => () => void;
  /** Local data that must never be uploaded, such as a store that hasn't loaded. */
  isEmpty?: (data: unknown) => boolean;
}

type Reply = { data?: unknown; updatedAt: string | null; unchanged?: boolean };

export interface Transport {
  /** Undefined entries are stores this user may not read. Throws on failure. */
  pull: (known: Record<string, string>) => Promise<Record<string, Reply | undefined>>;
  /** `conflict` holds the cloud copy when it is newer than `baseVersion`. Throws on failure. */
  push: (key: string, data: unknown, baseVersion: string, leaving: boolean) => Promise<
    { updatedAt: string; conflict?: undefined } | { conflict: { data: unknown; updatedAt: string } }
  >;
}

interface Tracked extends Channel {
  ready: boolean;
  updatedAt: string;
  /** JSON of the data the cloud is known to hold. Until the first read: what this device started with. */
  synced: string;
  pushing: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

export function createStoreSync(channels: Channel[], transport: Transport, debounceMs = 800) {
  const tracked: Tracked[] = channels.map((c) => ({
    ...c, ready: false, updatedAt: "", synced: JSON.stringify(c.read()), pushing: false, timer: null,
  }));
  let pulling: Promise<void> | null = null;

  const json = (c: Tracked) => JSON.stringify(c.read());
  const isDirty = (c: Tracked) => c.ready && json(c) !== c.synced && !c.isEmpty?.(c.read());

  async function push(c: Tracked, leaving = false) {
    if (c.timer) { clearTimeout(c.timer); c.timer = null; }
    if ((c.pushing && !leaving) || !isDirty(c)) return;
    c.pushing = true;
    const sent = json(c);
    try {
      const result = await transport.push(c.key, JSON.parse(sent), c.updatedAt, leaving);
      if (result.conflict) {
        const { data, updatedAt } = result.conflict;
        const merged = merge3(c.synced ? JSON.parse(c.synced) : undefined, c.read(), data);
        c.updatedAt = updatedAt;
        c.synced = JSON.stringify(data);
        c.apply(merged);
      } else {
        c.updatedAt = result.updatedAt;
        c.synced = sent;
      }
    } catch {
      return; // still dirty, so the next tick tries again
    } finally {
      c.pushing = false;
    }
    if (isDirty(c)) schedule(c); // changed while the push was on its way
  }

  function schedule(c: Tracked) {
    if (!c.ready) return;
    if (c.timer) clearTimeout(c.timer);
    c.timer = setTimeout(() => void push(c), debounceMs);
  }

  async function pull() {
    const known = Object.fromEntries(tracked.map((c) => [c.key, c.updatedAt]));
    const replies = await transport.pull(known);
    for (const c of tracked) {
      const reply = replies[c.key];
      if (!reply) continue;
      if (reply.unchanged) { c.ready = true; continue; }
      // Changed here since the request went out: keep it, it's about to be pushed.
      if (c.pushing || isDirty(c)) continue;
      if (c.ready && c.updatedAt !== known[c.key]) continue; // answer predates our own push

      if (reply.data === null || reply.data === undefined) {
        // The cloud really is empty: upload what this device has.
        const first = !c.ready;
        c.ready = true;
        c.synced = "";
        if (first) void push(c);
        continue;
      }
      const editedEarly = !c.ready && json(c) !== c.synced;
      c.updatedAt = reply.updatedAt ?? "";
      if (editedEarly) {
        // Edited before the first answer came back: keep that edit too.
        c.apply(merge3(JSON.parse(c.synced), c.read(), reply.data));
        c.synced = JSON.stringify(reply.data);
      } else {
        c.apply(reply.data);
        c.synced = json(c);
      }
      c.ready = true;
      if (editedEarly) schedule(c);
    }
  }

  const unsubscribe = tracked.map((c) => c.subscribe(() => schedule(c)));

  return {
    /** Send anything pending, then pick up changes from elsewhere. */
    async tick() {
      await Promise.all(tracked.map((c) => (c.timer ? undefined : push(c))));
      pulling ??= pull().finally(() => { pulling = null; });
      await pulling;
    },
    /** The page is being hidden or closed: send pending changes now. */
    flush() { tracked.forEach((c) => void push(c, true)); },
    stop() {
      tracked.forEach((c) => { if (c.timer) clearTimeout(c.timer); });
      unsubscribe.forEach((u) => u());
    },
  };
}
