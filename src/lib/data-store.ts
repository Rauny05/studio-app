/**
 * Generic Redis get/set for cloud sync.
 * Follows the exact same pattern as users-store.ts.
 * Keys: studio:sync:kanban | studio:sync:todos | studio:sync:reels
 */

function redisUrl() { return process.env.UPSTASH_REDIS_REST_URL; }
function redisToken() { return process.env.UPSTASH_REDIS_REST_TOKEN; }

export async function dataGet<T>(key: string): Promise<T | null> {
  const url = redisUrl();
  const token = redisToken();
  if (!url || !token) throw new Error("Redis env vars not set");

  const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`[data-store] Redis GET failed ${res.status}: ${text}`);
    throw new Error(`Redis GET failed: ${res.status}`);
  }

  const json = await res.json() as { result: string | T | null };
  if (json.result === null || json.result === undefined) return null;

  // Upstash may return the stored JSON as a string or already-parsed value
  if (typeof json.result === "string") {
    try {
      return JSON.parse(json.result) as T;
    } catch {
      return null;
    }
  }
  return json.result as T;
}

export async function dataSet<T>(key: string, value: T): Promise<void> {
  const url = redisUrl();
  const token = redisToken();
  if (!url || !token) throw new Error("Redis env vars not set");

  const res = await fetch(`${url}/set/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(value),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`[data-store] Redis SET failed ${res.status}: ${text}`);
    throw new Error(`Redis SET failed: ${res.status}`);
  }
}

export interface SyncEnvelope<T = unknown> {
  data: T;
  updatedAt: string;
}

export const syncKey = (key: string) => `studio:sync:${key}`;

async function command<T>(...args: string[]): Promise<T> {
  const url = redisUrl();
  const token = redisToken();
  if (!url || !token) throw new Error("Redis env vars not set");
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${args[0]} failed: ${res.status}`);
  return ((await res.json()) as { result: T }).result;
}

/** Several sync envelopes in one round trip. Missing keys come back as null. */
export async function getEnvelopes(keys: string[]): Promise<(SyncEnvelope | null)[]> {
  if (!keys.length) return [];
  const values = await command<unknown[]>("MGET", ...keys.map(syncKey));
  return values.map((v) => (typeof v === "string" ? JSON.parse(v) : v) as SyncEnvelope | null);
}

export async function putEnvelope(key: string, data: unknown): Promise<string> {
  const updatedAt = new Date().toISOString();
  await dataSet(syncKey(key), { data, updatedAt });
  return updatedAt;
}

/**
 * Runs a read-change-write on one sync key with nobody else writing it, so two
 * people saving at once can't erase each other.
 */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const lock = `studio:lock:${key}`;
  const token = crypto.randomUUID();
  const deadline = Date.now() + 6_000;
  while ((await command<string | null>("SET", lock, token, "NX", "PX", "8000")) !== "OK") {
    if (Date.now() > deadline) throw new Error(`Timed out waiting to save ${key}`);
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 80));
  }
  try {
    return await fn();
  } finally {
    // Release only our own lock, in case it expired and someone else holds it now.
    await command("EVAL", "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", "1", lock, token)
      .catch((err) => console.error(`[data-store] Could not release lock for ${key}:`, err));
  }
}
