import assert from "node:assert/strict";
import { test } from "node:test";
import { guardCase } from "./guard";
import { ApiError, fail, validatePolicy } from "./security";
import { DEFAULT_POLICY, pathOf, type CaseFile, type Staff } from "../../src/lib/app/model";

const staff = (role: Staff["role"]): Staff =>
  ({ id: "u", name: "کاربر", personnel: "1", title: "", unit: "", username: "u", role, active: true });

const base = { needAccountant: false, needFinance: false };
const ready = {
  ...base, id: "c1", step: "scale", rejected: false, stopped: false, returned: false, exit: null,
  marks: pathOf(base).map((slot) => ({ slot, stale: false })), history: [], messages: [], attachments: [],
} as unknown as CaseFile;

const leave = (tare: number, gross: number) =>
  guardCase(staff("weighbridge"), ready, { ...ready, exit: { tare, gross } as any }, DEFAULT_POLICY);

test("valid weights complete the exit", () => {
  assert.equal(leave(5000, 12000).step, "done");
});

test("impossible weights are rejected", () => {
  for (const [t, g] of [[12000, 5000], [5000, 5000], [0, 100], [-1, 100], [NaN, 100]]) {
    assert.throws(() => leave(t, g), (e) => e instanceof ApiError && e.code === "INVALID_WEIGHT");
  }
});

test("wrong role gets a readable 403", () => {
  assert.throws(
    () => guardCase(staff("archive"), ready, { ...ready, exit: { tare: 1, gross: 2 } as any }, DEFAULT_POLICY),
    (e) => e instanceof ApiError && e.status === 403,
  );
});

test("workflow failures carry a fixed status", () => {
  assert.throws(() => fail("CASE_NOT_FOUND"), (e) => e instanceof ApiError && e.status === 404);
});

test("malformed policy is rejected and extra fields dropped", () => {
  assert.throws(() => validatePolicy({ normal: {} }), ApiError);
  assert.deepEqual(validatePolicy({ ...DEFAULT_POLICY, extra: 1 }), DEFAULT_POLICY);
});

test("a new case starts unsigned, waiting for the sales expert", () => {
  const draft = { ...ready, marks: [{ slot: "sales" }], route: "normal" } as unknown as CaseFile;
  const created = guardCase(staff("sales"), null, draft, DEFAULT_POLICY);
  assert.equal(created.step, "sales");
  assert.deepEqual(created.marks, []);
});


test("sales expert can create a voucher case and it waits for their first approval", () => {
  const draft = {
    id: "sales-upload-1",
    route: "normal",
    originalName: "voucher.jpg",
    originalUrl: "storage://voucher.jpg",
    needAccountant: false,
    needFinance: false,
    policyNote: "",
    note: "",
    marks: [{ slot: "sales", stale: false }],
    attachments: [],
    messages: [],
    history: [],
  } as unknown as CaseFile;

  const created = guardCase(staff("sales"), null, draft, DEFAULT_POLICY);
  assert.equal(created.createdBy, "کاربر");
  assert.equal(created.step, "sales");
  assert.deepEqual(created.marks, []);
  assert.equal(created.history[0].actor, "کاربر");
});

test("roles outside sales upload permissions cannot create a voucher case", () => {
  const draft = { ...ready, route: "normal", originalName: "voucher.jpg", originalUrl: "storage://voucher.jpg" } as unknown as CaseFile;
  assert.throws(
    () => guardCase(staff("finance"), null, draft, DEFAULT_POLICY),
    (e) => e instanceof ApiError && e.status === 403,
  );
});
