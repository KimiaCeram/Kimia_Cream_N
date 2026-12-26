import assert from "node:assert/strict";
import { test } from "node:test";
import handler from "./main";
import { APPWRITE } from "./client";
import { startFakeAppwrite } from "./fake-appwrite";

test("admin reset, forced change, and access control", async () => {
  const fake = await startFakeAppwrite();
  const profiles = fake.table(APPWRITE.tables.profiles);
  for (const [id, role] of [["boss", "admin"], ["ali", "sales"]]) {
    profiles.set(id, { $id: id, name: id, username: id, role, active: true });
    fake.labels.set(id, ["kimia"]);
  }
  const logs: string[] = [];
  const run = (uid: string, body: object) =>
    handler({
      req: { headers: { "x-appwrite-user-id": uid, "x-appwrite-key": "k" }, bodyText: JSON.stringify(body) },
      res: { json: (data: any, status = 200) => ({ status, data }) },
      error: () => {},
      log: (m: string) => logs.push(m),
    }) as Promise<{ status: number; data: any }>;

  try {
    assert.equal((await run("ali", { action: "resetPassword", id: "boss" })).status, 403);
    assert.equal((await run("boss", { action: "resetPassword", id: "boss" })).status, 403);
    assert.equal((await run("ali", { action: "finishReset", password: "whatever-123" })).status, 403);

    const r = await run("boss", { action: "resetPassword", id: "ali" });
    assert.equal(r.status, 200);
    assert.equal(r.data.password.length, 12);
    assert.equal(fake.passwords.get("ali"), r.data.password);
    assert.deepEqual(fake.signedOut, ["ali"]);
    assert.deepEqual(fake.labels.get("ali"), ["mustchange"]);
    assert.ok(!logs.join().includes(r.data.password));

    assert.equal((await run("ali", { action: "policy" })).data.code, "MUST_CHANGE_PASSWORD");
    await run("boss", { action: "setActive", id: "ali", active: true });
    assert.deepEqual(fake.labels.get("ali"), ["mustchange"]);
    assert.equal((await run("ali", { action: "finishReset", password: "short" })).status, 400);
    assert.equal((await run("ali", { action: "finishReset", password: "new-password-1" })).status, 200);
    assert.deepEqual(fake.labels.get("ali"), ["kimia"]);
  } finally {
    fake.close();
  }
});
