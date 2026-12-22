import { test } from "node:test";
import assert from "node:assert/strict";
import { createStoreSync, merge3, type Transport } from "../src/lib/store-sync.ts";

type Data = { todos: { id: string; t: string }[] };

function setup(local: Data, cloud: Data | null) {
  let data = local;
  const listeners = new Set<() => void>();
  const store = {
    get: () => data,
    set: (d: Data) => { data = d; listeners.forEach((l) => l()); },
  };
  const server = { data: cloud as unknown, v: 1, down: false, pushes: 0 };
  const transport: Transport = {
    async pull(known) {
      if (server.down) throw new Error("down");
      const updatedAt = String(server.v);
      return { todos: known.todos === updatedAt ? { updatedAt, unchanged: true } : { data: server.data, updatedAt } };
    },
    async push(_key, next, base) {
      if (server.down) throw new Error("down");
      if (server.data && base !== String(server.v)) return { conflict: { data: server.data, updatedAt: String(server.v) } };
      server.data = next; server.v++; server.pushes++;
      return { updatedAt: String(server.v) };
    },
  };
  const sync = createStoreSync([{
    key: "todos", read: store.get, apply: (d) => store.set(d as Data),
    subscribe: (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
  }], transport, 5);
  return { store, server, sync };
}
const T = (...ids: string[]): Data => ({ todos: ids.map((id) => ({ id, t: id })) });
const ids = (d: unknown) => (d as Data).todos.map((x) => x.id).sort();
const wait = () => new Promise((r) => setTimeout(r, 30));

test("loading cloud data does not send it straight back", async () => {
  const { store, server, sync } = setup(T("old"), T("a"));
  await sync.tick(); await wait();
  assert.deepEqual(ids(store.get()), ["a"]);
  assert.equal(server.pushes, 0);
  sync.stop();
});

test("a failed first read never uploads local data", async () => {
  const { store, server, sync } = setup(T("seed"), T("a"));
  server.down = true;
  await assert.rejects(sync.tick());
  store.set(T("seed", "x")); await wait();
  server.down = false;
  assert.equal(server.pushes, 0);
  sync.stop();
});

test("an edit survives a refresh and a failed push", async () => {
  const { store, server, sync } = setup(T(), T("a"));
  await sync.tick();
  server.down = true;
  store.set(T("a", "mine")); await wait();
  server.down = false;
  await sync.tick();
  assert.deepEqual(ids(server.data), ["a", "mine"]);
  sync.stop();
});

test("edits from two devices are merged", async () => {
  const { store, server, sync } = setup(T(), T("a"));
  await sync.tick();
  server.data = T("a", "theirs"); server.v++;
  store.set(T("a", "mine"));
  await wait(); await sync.tick(); await wait();
  assert.deepEqual(ids(server.data), ["a", "mine", "theirs"]);
  assert.deepEqual(ids(store.get()), ["a", "mine", "theirs"]);
  sync.stop();
});

test("an edit made before the first answer is kept", async () => {
  const { store, server, sync } = setup(T("a"), T("a", "b"));
  store.set(T("a", "early"));
  await sync.tick(); await wait();
  assert.deepEqual(ids(server.data), ["a", "b", "early"]);
  sync.stop();
});

test("a deletion on one side stays deleted", () => {
  assert.deepEqual(ids(merge3(T("a", "b"), T("a"), T("a", "b", "c"))), ["a", "c"]);
});
