import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApiError,
  BOOTSTRAP_ROW_ID,
  MAX_IMAGE_BYTES,
  applyNoticeRead,
  assertCanReturn,
  isInitialAdmin,
  marksAfterReturn,
  revisionRowId,
  tryUniqueClaim,
  validateImageDataUrl,
  validateMethod,
  validatePos,
} from "./security.ts";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("return finance → accountant when accountant is on the path", () => {
  const { toIdx, path } = assertCanReturn(
    { needAccountant: true, needFinance: true, step: "finance" },
    "accountant",
  );
  assert.equal(path.includes("accountant"), true);
  assert.ok(toIdx < path.indexOf("finance"));
  const marks = [
    { slot: "sales", stale: false },
    { slot: "salesMgr", stale: false },
    { slot: "accountant", stale: false },
    { slot: "finance", stale: false },
  ];
  const next = marksAfterReturn(marks, path, toIdx);
  assert.equal(next.find((m) => m.slot === "sales")!.stale, false);
  assert.equal(next.find((m) => m.slot === "salesMgr")!.stale, false);
  assert.equal(next.find((m) => m.slot === "accountant")!.stale, true);
  assert.equal(next.find((m) => m.slot === "finance")!.stale, true);
});

test("reject return to accountant when accountant is excluded", () => {
  assert.throws(
    () => assertCanReturn({ needAccountant: false, needFinance: true, step: "finance" }, "accountant"),
    (e: unknown) => e instanceof ApiError && e.code === "INVALID_SLOT",
  );
});

test("reject return to a later stage", () => {
  assert.throws(
    () => assertCanReturn({ needAccountant: true, needFinance: true, step: "salesMgr" }, "finance"),
    (e: unknown) => e instanceof ApiError && e.status === 400,
  );
});

test("reject return to the current stage", () => {
  assert.throws(
    () => assertCanReturn({ needAccountant: true, needFinance: true, step: "accountant" }, "accountant"),
    (e: unknown) => e instanceof ApiError && e.code === "INVALID_SLOT",
  );
});

test("reject invalid workflow stages", () => {
  assert.throws(
    () => assertCanReturn({ needAccountant: true, needFinance: true, step: "finance" }, "ceo"),
    (e: unknown) => e instanceof ApiError,
  );
  assert.throws(
    () => assertCanReturn({ needAccountant: true, needFinance: true, step: "scale" }, "sales"),
    (e: unknown) => e instanceof ApiError && e.code === "INVALID_SLOT",
  );
  assert.throws(
    () => assertCanReturn({ needAccountant: true, needFinance: false, step: "ceo" }, "finance"),
    (e: unknown) => e instanceof ApiError,
  );
});

test("only one initial administrator", async () => {
  const locks = new Map<string, string>();
  const profiles = 0;
  const a: string = tryUniqueClaim(locks, BOOTSTRAP_ROW_ID, "user-a");
  const b: string = tryUniqueClaim(locks, BOOTSTRAP_ROW_ID, "user-b");
  assert.equal(a, "created");
  assert.equal(b, "other");
  assert.equal(isInitialAdmin(a !== "other", profiles), true);
  assert.equal(isInitialAdmin(b !== "other", profiles), false);
});

test("simultaneous first registrations — second is not admin", () => {
  const locks = new Map<string, string>();
  const results = ["u1", "u2"].map((id) => tryUniqueClaim(locks, BOOTSTRAP_ROW_ID, id));
  const admins = results.filter((r) => isInitialAdmin(r !== "other", 0));
  assert.equal(admins.length, 1);
});

test("existing profiles block a late bootstrap claim from becoming admin", () => {
  const locks = new Map<string, string>();
  const claimed = tryUniqueClaim(locks, BOOTSTRAP_ROW_ID, "late") !== "other";
  assert.equal(isInitialAdmin(claimed, 3), false);
});

test("subsequent registration keeps requested role path (not admin)", () => {
  assert.equal(isInitialAdmin(false, 1), false);
});

test("two simultaneous approvals — one revision lock", () => {
  const locks = new Map<string, string>();
  const caseId = "case-1";
  const rev = 4;
  const row = revisionRowId(caseId, rev + 1);
  const a = tryUniqueClaim(locks, row, "approver-a");
  const b = tryUniqueClaim(locks, row, "approver-b");
  assert.equal(a, "created");
  assert.equal(b, "other");
  assert.notEqual(revisionRowId(caseId, rev + 1), revisionRowId(caseId, rev + 2));
});

test("concurrent approval and return share the same revision slot", () => {
  const locks = new Map<string, string>();
  const id = revisionRowId("case-9", 2);
  assert.equal(tryUniqueClaim(locks, id, "approve"), "created");
  assert.equal(tryUniqueClaim(locks, id, "return"), "other");
});

test("concurrent version update and approval cannot both commit the same rev", () => {
  const locks = new Map<string, string>();
  const id = revisionRowId("case-3", 8);
  const winners = ["version", "approve"].filter((op) => tryUniqueClaim(locks, id, op) === "created");
  assert.deepEqual(winners, ["version"]);
});

test("notice read keeps protected fields", () => {
  const existing = { id: "n1", text: "سرور", at: "t", caseId: "c1", read: false };
  const next = applyNoticeRead(existing, true);
  assert.equal(next.read, true);
  assert.equal(next.text, "سرور");
  assert.equal(next.caseId, "c1");
  assert.equal(next.at, "t");
});

test("notice rejects non-boolean read and does not accept a fabricated body", () => {
  const existing = { id: "n1", text: "سرور", at: "t", caseId: "c1", read: false };
  assert.throws(
    () => applyNoticeRead(existing, "true"),
    (e: unknown) => e instanceof ApiError && e.code === "INVALID_NOTICE",
  );
});

test("signature and stamp data urls are accepted images", () => {
  assert.equal(validateMethod("stamp"), "stamp");
  assert.equal(validateMethod("sign"), "sign");
  const out = validateImageDataUrl(png);
  assert.ok(out?.startsWith("data:image/png;base64,"));
});

test("malformed image rejected", () => {
  assert.throws(() => validateImageDataUrl("data:text/html;base64,AAAA"), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validateImageDataUrl("not-a-data-url"), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validateMethod("forge"), (e: unknown) => e instanceof ApiError);
});

test("oversized image rejected", () => {
  const raw = Buffer.alloc(MAX_IMAGE_BYTES + 10, 1).toString("base64");
  const url = `data:image/png;base64,${raw}`;
  assert.throws(
    () => validateImageDataUrl(url),
    (e: unknown) => e instanceof ApiError && e.code === "IMAGE_TOO_LARGE",
  );
});

test("invalid placement coordinates rejected", () => {
  assert.throws(() => validatePos({ x: NaN, y: 0.5, w: 0.1, h: 0.1, r: 0 }), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validatePos({ x: 0.2, y: 0.2, w: 0.1, h: 0.1, r: Infinity }), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validatePos({ x: -0.1, y: 0.9, w: 0.15, h: 0.13, r: 0 }), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validatePos({ x: 0.5, y: 0.5, w: 0, h: 0.1, r: 0 }), (e: unknown) => e instanceof ApiError);
  assert.throws(() => validatePos({ x: 0.5, y: 1.2, w: 0.1, h: 0.1, r: 0 }), (e: unknown) => e instanceof ApiError);
});

test("valid placement from the existing 0..1 coordinate system is kept", () => {
  const pos = validatePos({ x: 0.891, y: 0.905, w: 0.15, h: 0.13, r: -3 });
  assert.deepEqual(pos, { x: 0.891, y: 0.905, w: 0.15, h: 0.13, r: -3 });
  assert.equal(validateImageDataUrl(undefined), undefined);
  assert.equal(validatePos(undefined), undefined);
});

test("signature placement must remain fully inside the page", async () => {
  const { validatePos } = await import("./security");
  assert.deepEqual(validatePos({ x: 0.5, y: 0.5, w: 0.2, h: 0.2, r: 0 }), { x: 0.5, y: 0.5, w: 0.2, h: 0.2, r: 0 });
  assert.throws(() => validatePos({ x: 0.05, y: 0.5, w: 0.2, h: 0.2, r: 0 }), /کادر امضا/);
  // همین کادر بدون چرخش داخل برگه است و فقط پس از چرخش بیرون می‌زند
  assert.ok(validatePos({ x: 0.5, y: 0.3, w: 0.8, h: 0.2, r: 0 }));
  assert.throws(() => validatePos({ x: 0.5, y: 0.3, w: 0.8, h: 0.2, r: 90 }), /کادر امضا/);
});
