import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_TTL_MS, claimRevision, withRevisionLock, type LockStore } from "./security";

function fakeStore() {
  const rows = new Map<string, number>();
  const store: LockStore = {
    async create(id) {
      if (rows.has(id)) throw { code: 409 };
      rows.set(id, Date.now());
    },
    createdAt: async (id) => rows.get(id)!,
    remove: async (id) => rows.delete(id),
  };
  return { rows, store };
}

const isConflict = (e: any) => e.code === "CONFLICT";
const ok = { currentRev: async () => 0, prepare: async () => "data", write: async () => {} };
const boom = async (): Promise<never> => {
  throw new Error("boom");
};

test("failed preparation releases the lock so another user can retry", async () => {
  const { rows, store } = fakeStore();
  await assert.rejects(withRevisionLock(store, "c", 1, { ...ok, prepare: boom }), /boom/);
  assert.equal(rows.size, 0);
  assert.equal(await withRevisionLock(store, "c", 1, ok), "data");
});

test("fresh lock blocks, abandoned lock is taken over once", async () => {
  const { store } = fakeStore();
  await claimRevision(store, "c", 1);
  await assert.rejects(claimRevision(store, "c", 1), isConflict);

  const later = Date.now() + LOCK_TTL_MS + 1000;
  // ردیف تازه نسبت به «later» کهنه نیست
  const realNow = Date.now;
  Date.now = () => later;
  try {
    const results = await Promise.allSettled([claimRevision(store, "c", 1), claimRevision(store, "c", 1)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  } finally {
    Date.now = realNow;
  }
});

test("failed write keeps the lock until it expires", async () => {
  const { rows, store } = fakeStore();
  await assert.rejects(withRevisionLock(store, "c", 1, { ...ok, write: boom }), /boom/);
  assert.equal(rows.size, 1);
});

test("stale request cannot overwrite a newer revision", async () => {
  const { store } = fakeStore();
  let wrote = false;
  const steps = { ...ok, currentRev: async () => 1, write: async () => void (wrote = true) };
  await assert.rejects(withRevisionLock(store, "c", 1, steps), isConflict);
  assert.equal(wrote, false);
});
