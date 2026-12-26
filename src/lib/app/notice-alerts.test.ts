import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeText, takeFresh } from "./notice-alerts.ts";

const n = (id: string, read = false) => ({ id, text: id, at: "", caseId: "", read });

test("only new, unread, non-own notices pop up, once", () => {
  const seen = new Set(["a"]);
  const list = [n("a"), n("b"), n("c", true), n("d")];
  assert.deepEqual(takeFresh(list, seen, new Set(["d"])).map((x) => x.id), ["b"]);
  assert.deepEqual(takeFresh(list, seen, new Set()), []);
});

test("badge caps at 99+", () => {
  assert.equal(badgeText(3), "۳");
  assert.equal(badgeText(150), "۹۹+");
});
