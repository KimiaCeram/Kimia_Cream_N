/** آزمون سرتاسری گردش تأیید: درخواست‌ها به همان main.ts می‌روند و فقط Appwrite ساختگی است. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startFakeAppwrite } from "./fake-appwrite";
import { canActOnStep, DEFAULT_POLICY, SLOT_ROLE, type CaseFile, type Role, type Slot } from "../../src/lib/app/model";

const CASES = "6b295a5a001cb806678b";
const PATH: Slot[] = ["sales", "salesMgr", "accountant", "finance", "ceo"];
const ROLES: Role[] = ["admin", "sales", "salesManager", "accountant", "finance", "ceo", "weighbridge", "archive"];

let fake: Awaited<ReturnType<typeof startFakeAppwrite>>;
let main: (ctx: any) => Promise<{ status: number; body: any }>;

before(async () => {
  fake = await startFakeAppwrite();
  main = (await import("./main")).default as any;
});
after(() => fake.close());

const call = (uid: string, body: object) =>
  main({
    req: { headers: { "x-appwrite-user-id": uid, "x-appwrite-key": "k" }, bodyText: JSON.stringify(body) },
    res: { json: (b: any, status = 200) => ({ status, body: b }) },
    error: () => {},
  });

beforeEach(() => {
  fake.tables.clear();
  for (const role of ROLES) {
    fake.table("profiles").set(role, { $id: role, username: role, name: role, role, title: role, unit: "", personnel: "1", active: true });
  }
});

function draft(over: Partial<CaseFile> = {}): CaseFile {
  return {
    id: "PR-1404-600", createdAt: "1405/01/01 10:00", createdBy: "sales", route: "normal", needAccountant: true, needFinance: true,
    policyNote: "", note: "", originalName: "a.png", originalUrl: "awfile:abc", step: "sales", rejected: false, rejectReason: "",
    returned: false, stopped: false, history: [], marks: [], attachments: [], messages: [], exit: null, ...over,
  };
}

function seed(step: CaseFile["step"]) {
  fake.tables.delete("6b295b5700261339ba19"); // قفل‌های نسخه‌ی آزمون قبلی
  const c = draft({ step });
  fake.table(CASES).set(c.id, { $id: c.id, data: JSON.stringify(c) });
}
const stored = (): CaseFile => JSON.parse(fake.table(CASES).get("PR-1404-600")!.data);

const actions = {
  approve: () => ({ action: "approve", caseId: "PR-1404-600", method: "stamp" }),
  reject: () => ({ action: "reject", caseId: "PR-1404-600", reason: "دلیل آزمون" }),
  return: () => ({ action: "return", caseId: "PR-1404-600", to: "sales", reason: "دلیل آزمون" }),
};

for (const [name, body] of Object.entries(actions)) {
  test(`${name}: only the current stage owner is allowed, for every role and stage`, async () => {
    for (const step of PATH) {
      for (const role of ROLES) {
        seed(step);
        const r = await call(role, body());
        const owner = role === SLOT_ROLE[step];
        const label = `${name} ${role}@${step}: ${r.status} ${r.body.code ?? ""}`;
        if (!owner) {
          assert.equal(r.status, 403, label);
          assert.deepEqual(stored(), draft({ step }), `case changed: ${label}`);
        } else if (name === "return" && step === "sales") {
          assert.equal(r.body.code, "INVALID_SLOT", label); // مرحله‌ی قبلی ندارد
        } else {
          assert.equal(r.status, 200, label);
        }
      }
    }
  });
}

test("admin cannot reject, approve or return at the weighbridge stage either", async () => {
  for (const body of Object.values(actions)) {
    seed("scale");
    assert.notEqual((await call("admin", body())).status, 200);
    assert.deepEqual(stored(), draft({ step: "scale" }));
  }
});

test("sales expert: sign up, get activated, upload a voucher and stamp it", async () => {
  fake.tables.clear();
  assert.equal((await call("boss", { action: "signup", name: "مدیر سیستم", role: "sales" })).status, 200);
  assert.equal((await call("seller", { action: "signup", name: "فروشنده", role: "sales" })).status, 200);
  const profile = () => fake.table("profiles").get("seller")!;
  assert.equal(profile().role, "sales");
  assert.equal(profile().active, false);
  assert.equal((await call("seller", { action: "saveCase", case: draft() })).body.code, "INACTIVE");
  assert.equal((await call("boss", { action: "setActive", id: "seller", active: true })).status, 200);
  assert.equal(profile().active, true);
  assert.deepEqual(fake.labels.get("seller"), ["kimia"]);
  assert.equal((await call("seller", { action: "saveCase", case: draft({ createdBy: "فروشنده" }) })).status, 200);
  assert.equal(stored().step, "sales");
  const r = await call("seller", { action: "approve", caseId: "PR-1404-600", method: "stamp" });
  assert.equal(r.status, 200, r.body.error);
  assert.equal(stored().step, "salesMgr");
});

test("five approvals in order, then administrative approval is over", async () => {
  assert.equal((await call("sales", { action: "saveCase", case: draft() })).status, 200);
  for (const slot of PATH) {
    const r = await call(SLOT_ROLE[slot], actions.approve());
    assert.equal(r.status, 200, `${slot}: ${r.body.error}`);
  }
  assert.equal(stored().step, "scale");
  assert.deepEqual(stored().marks.map((m) => m.slot), PATH);
  for (const role of ROLES) assert.notEqual((await call(role, actions.approve())).status, 200, role);
});

test("optional accountant and finance stages are still skipped when switched off", async () => {
  assert.equal((await call("sales", { action: "saveCase", case: draft({ route: "export" }) })).status, 200);
  assert.equal(stored().needFinance, DEFAULT_POLICY.export.finance);
  for (const role of ["sales", "salesManager", "accountant", "ceo"]) assert.equal((await call(role, actions.approve())).status, 200, role);
  assert.equal(stored().step, "scale");
});

test("a forged role or slot in the request body is ignored", async () => {
  seed("finance");
  const r = await call("admin", { ...actions.approve(), role: "finance", step: "finance", me: { role: "finance" } });
  assert.equal(r.status, 403);
  assert.deepEqual(stored(), draft({ step: "finance" }));
});

test("saveCase cannot move the stage for anyone but the current owner", async () => {
  for (const step of [...PATH, "scale"] as const) {
    for (const role of ROLES) {
      for (const to of [...PATH, "scale", "done"] as const) {
        if (to === step) continue;
        seed(step);
        const r = await call(role, { action: "saveCase", case: draft({ step: to }) });
        const allowed = canActOnStep(role, step) && PATH.indexOf(to as Slot) >= 0 && PATH.indexOf(to as Slot) < PATH.indexOf(step as Slot);
        assert.equal(r.status === 200, allowed, `${role}: ${step} → ${to}`);
        if (!allowed) assert.equal(stored().step, step);
      }
    }
  }
});

test("saveCase cannot inject signatures or clear a rejection", async () => {
  seed("finance");
  const forged = draft({ step: "finance", rejected: true, marks: [{ id: "x", slot: "finance", user: "x", title: "", at: "", method: "stamp", stale: false }] });
  forged.messages = [{ id: "m1", who: "x", at: "", text: "سلام" }];
  assert.equal((await call("admin", { action: "saveCase", case: forged })).status, 200);
  assert.deepEqual(stored().marks, []);
  assert.equal(stored().rejected, false);
});

test("a new case with an already used number cannot touch the existing case", async () => {
  seed("salesMgr");
  const r = await call("salesManager", { action: "saveCase", case: draft({ createdAt: "1405/02/02 12:00", step: "sales" }) });
  assert.equal(r.body.code, "DUPLICATE_CASE");
  assert.equal(stored().step, "salesMgr");
});

test("admin still manages users and settings and keeps the stop action", async () => {
  assert.equal((await call("admin", { action: "setActive", id: "sales", active: false })).status, 200);
  assert.equal(fake.table("profiles").get("sales")!.active, false);
  assert.equal((await call("admin", { action: "policy", policy: DEFAULT_POLICY })).status, 200);
  seed("finance");
  assert.equal((await call("admin", { action: "stop", caseId: "PR-1404-600", reason: "دلیل آزمون" })).status, 200);
});
