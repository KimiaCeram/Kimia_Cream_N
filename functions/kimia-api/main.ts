import { init, users, tablesDB, APPWRITE, Query } from "./client";
import * as wf from "./workflow";
import { guardCase } from "./guard";
import { DEFAULT_POLICY } from "../../src/lib/app/model";

const db = APPWRITE.databaseId;
const T = APPWRITE.tables;
const read = (id: string) => [`read("user:${id}")`, `read("label:kimia")`];
function need(ok: unknown, msg = "این عملیات برای نقش شما مجاز نیست.") {
  if (!ok) throw new Error(msg);
}

async function profile(id: string) {
  const r: any = await tablesDB().getRow({ databaseId: db, tableId: T.profiles, rowId: id });
  need(r.active, "حساب شما فعال نیست.");
  return wf.mapProfile(r);
}

async function handle(uid: string, b: any) {
  if (b.action === "signup") {
    const u = await users().get({ userId: uid });
    const first = (await tablesDB().listRows({ databaseId: db, tableId: T.profiles, queries: [Query.limit(1)] })).total === 0;
    await wf.createProfileAfterSignup(uid, u.email.split("@")[0], String(b.name ?? ""), String(b.role));
    await tablesDB().updateRow({ databaseId: db, tableId: T.profiles, rowId: uid, permissions: read(uid) });
    if (first) await users().updateLabels({ userId: uid, labels: ["kimia"] });
    return {};
  }
  const me = await profile(uid);
  switch (b.action) {
    case "setActive": {
      need(me.role === "admin" && b.id !== uid);
      await wf.setActive(b.id, !!b.active);
      await users().updateLabels({ userId: b.id, labels: b.active ? ["kimia"] : [] });
      return {};
    }
    case "policy":
      need(me.role === "admin" || me.role === "salesManager");
      await wf.upsertPolicy(b.policy, uid);
      return {};
    case "notice": {
      const n = b.notice;
      const old: any = await tablesDB().getRow({ databaseId: db, tableId: T.notices, rowId: n.id }).catch(() => null);
      await wf.upsertNotices([old ? { ...JSON.parse(old.data), read: !!n.read } : n], uid);
      return {};
    }
    case "saveCase": {
      const row: any = await tablesDB().getRow({ databaseId: db, tableId: T.cases, rowId: b.case.id }).catch((e) => {
        if (e.code === 404) return null;
        throw e;
      });
      const policy = (await wf.fetchPolicy()) ?? DEFAULT_POLICY;
      const next = guardCase(me, row ? JSON.parse(row.data) : null, b.case, policy);
      const data = { data: JSON.stringify(next), updated_by: uid, updated_at: new Date().toISOString() };
      const args = { databaseId: db, tableId: T.cases, rowId: next.id, data };
      // ساخت و ویرایش جدا هستند تا پرونده‌ی موجود هرگز بازنویسی نشود
      if (row) await tablesDB().updateRow(args);
      else await tablesDB().createRow(args);
      return {};
    }
    case "approve": return wf.rpcApprove(b.caseId, b.method, b.dataUrl, b.pos);
    case "reject": return wf.rpcReject(b.caseId, String(b.reason));
    case "return": return wf.rpcReturn(b.caseId, b.to, String(b.reason));
    case "stop": return wf.rpcStop(b.caseId, String(b.reason));
    case "version": return wf.rpcNewVersion(b.caseId, String(b.name), String(b.url));
    default: throw new Error("درخواست نامعتبر است.");
  }
}

export default async ({ req, res, error }: any) => {
  const uid = req.headers["x-appwrite-user-id"];
  if (!uid) return res.json({ error: "UNAUTHORIZED" }, 401);
  try {
    init(uid, req.headers["x-appwrite-key"]);
    return res.json(await handle(uid, JSON.parse(req.bodyText || "{}")));
  } catch (e: any) {
    error(String(e?.stack || e));
    return res.json({ error: e?.message || "خطا" }, 400);
  }
};
