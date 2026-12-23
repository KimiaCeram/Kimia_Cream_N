import test from "node:test";
import assert from "node:assert/strict";
import { noticesToPush } from "./notices";
import { forgetSessionIfNeeded, setRemember } from "./remember";

const n = (id: string, read = false) => ({ id, text: "t", at: "", caseId: "c", read });

test("locally created notices are never sent; read changes of server notices are", () => {
  const known = new Map([["server", JSON.stringify(n("server"))]]);
  assert.deepEqual(noticesToPush([n("local"), n("server")], known), []);
  assert.equal(noticesToPush([n("local"), n("server", true)], known)[0][0].id, "server");
});

test("session ends only when not remembered, new window and no live heartbeat", async () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  const g = globalThis as any;
  Object.defineProperty(g, "localStorage", { value: store(), configurable: true });
  const fresh = () => Object.defineProperty(g, "sessionStorage", { value: store(), configurable: true });
  let ended = 0;
  const end = async () => { ended++; };
  const later = Date.now() + 10 * 60_000;
  fresh(); setRemember(true); fresh();
  assert.equal(await forgetSessionIfNeeded(end, later), false);
  setRemember(false);
  assert.equal(await forgetSessionIfNeeded(end, later), false); // same tab
  fresh();
  assert.equal(await forgetSessionIfNeeded(end), false); // another window still alive
  assert.equal(await forgetSessionIfNeeded(end, later), true);
  assert.equal(ended, 1);
});
