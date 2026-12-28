import { init, users, tablesDB, storage, APPWRITE } from "./client";
import * as wf from "./workflow";
import { guardCase } from "./guard";
import { assertStoredFile } from "./files";
import { MUST_CHANGE, tempPassword } from "./password";
import { DEFAULT_POLICY } from "../../src/lib/app/model";
import { ApiError, conflict, isConflictError, validatePolicy } from "./security";

const db = APPWRITE.databaseId;
const T = APPWRITE.tables;
const read = (id: string) => [`read("user:${id}")`, `read("label:kimia")`];

function forbid(ok: unknown, msg = "این عملیات برای نقش شما مجاز نیست.") {
  if (!ok) throw new ApiError(403, msg, "FORBIDDEN");
}

async function profile(id: string) {
  let r: any;
  try {
    r = await tablesDB().getRow({ databaseId: db, tableId: T.profiles, rowId: id });
  } catch {
    throw new ApiError(403, "حساب شما فعال نیست.", "INACTIVE");
  }
  if (!r.active) throw new ApiError(403, "حساب شما فعال نیست.", "INACTIVE");
  return wf.mapProfile(r);
}

function requireId(value: unknown, msg: string): string {
  if (typeof value !== "string" || !value.trim()) throw new ApiError(400, msg, "INVALID_REQUEST");
  return value;
}

async function handle(uid: string, b: any, log: (message: string) => void) {
  const mustChange = (await users().get({ userId: uid })).labels?.includes(MUST_CHANGE);
  if (b.action === "finishReset") {
    forbid(mustChange);
    await profile(uid);
    if (typeof b.password !== "string" || b.password.length < 8 || b.password.length > 256) {
      throw new ApiError(400, "رمز عبور باید حداقل ۸ کاراکتر باشد.", "INVALID_PASSWORD");
    }
    await users().updatePassword({ userId: uid, password: b.password });
    await users().updateLabels({ userId: uid, labels: ["kimia"] });
    return {};
  }
  if (mustChange) throw new ApiError(403, "ابتدا رمز موقت را تغییر دهید.", "MUST_CHANGE_PASSWORD");
  if (b.action === "signup") {
    if (typeof b.name !== "string" || !b.name.trim()) {
      throw new ApiError(400, "نام را وارد کنید.", "INVALID_REQUEST");
    }
    const u = await users().get({ userId: uid });
    const staff = await wf.createProfileAfterSignup(uid, u.email.split("@")[0], String(b.name ?? ""), String(b.role ?? ""));
    await tablesDB().updateRow({ databaseId: db, tableId: T.profiles, rowId: uid, permissions: read(uid) });
    if (staff.role === "admin" && staff.active) await users().updateLabels({ userId: uid, labels: ["kimia"] });
    return {};
  }
  const me = await profile(uid);
  switch (b.action) {
    case "setActive": {
      forbid(me.role === "admin" && b.id !== uid);
      requireId(b.id, "شناسه کاربر نامعتبر است.");
      await wf.setActive(b.id, !!b.active);
      const pending = (await users().get({ userId: b.id })).labels?.includes(MUST_CHANGE);
      await users().updateLabels({ userId: b.id, labels: pending ? [MUST_CHANGE] : b.active ? ["kimia"] : [] });
      return {};
    }
    case "resetPassword": {
      forbid(me.role === "admin" && b.id !== uid);
      const id = requireId(b.id, "شناسه کاربر نامعتبر است.");
      await profile(id).catch(() => {
        throw new ApiError(400, "بازنشانی رمز فقط برای حساب فعال ممکن است.", "INACTIVE_TARGET");
      });
      const before = (await users().get({ userId: id })).labels ?? [];
      const password = tempPassword();
      // اول دسترسی به داده‌ها بسته می‌شود، بعد رمز عوض و نشست‌ها پایان می‌یابند
      await users().updateLabels({ userId: id, labels: [MUST_CHANGE] });
      try {
        await users().updatePassword({ userId: id, password });
      } catch (e) {
        await users().updateLabels({ userId: id, labels: before });
        throw e;
      }
      await users().deleteSessions({ userId: id });
      log(`password reset: admin=${uid} user=${id}`);
      return { password };
    }
    case "policy":
      forbid(me.role === "admin" || me.role === "salesManager");
      await wf.upsertPolicy(validatePolicy(b.policy), uid);
      return {};
    case "notice": {
      const n = b.notice;
      if (!n || typeof n !== "object") throw new ApiError(400, "اعلان نامعتبر است.", "INVALID_NOTICE");
      await wf.markNoticeRead(requireId(n.id, "شناسه اعلان نامعتبر است."), n.read, uid);
      return {};
    }
    case "saveCase": {
      if (!b.case || typeof b.case !== "object") throw new ApiError(400, "پرونده نامعتبر است.", "INVALID_REQUEST");
      requireId(b.case.id, "شناسه پرونده نامعتبر است.");
      const row: any = await tablesDB().getRow({ databaseId: db, tableId: T.cases, rowId: b.case.id }).catch((e) => {
        if (e.code === 404) return null;
        throw e;
      });
      const policy = (await wf.fetchPolicy()) ?? DEFAULT_POLICY;
      const prev = row ? JSON.parse(row.data) : null;
      const next = guardCase(me, prev, b.case, policy);
      const added = next.attachments.slice(prev?.attachments.length ?? 0).map((a) => a.dataUrl);
      for (const ref of prev ? added : [next.originalUrl, ...added]) await assertStoredFile(ref, storage().getFile);
      if (row) {
        await wf.saveCaseGuarded(prev, next, uid);
      } else {
        const data = {
          data: JSON.stringify({ ...next, rev: 1 }),
          updated_by: uid,
          updated_at: new Date().toISOString(),
        };
        try {
          await tablesDB().createRow({ databaseId: db, tableId: T.cases, rowId: next.id, data });
        } catch (e) {
          if (isConflictError(e)) throw conflict();
          throw e;
        }
      }
      return {};
    }
    case "chat": {
      const text = String(b.text ?? "").trim().slice(0, 2000);
      const to = requireId(b.to, "گیرنده نامعتبر است.");
      forbid(text);
      if (to !== "all") await profile(to);
      const permissions = to === "all" ? ['read("label:kimia")'] : [...new Set([uid, to])].map((id) => `read("user:${id}")`);
      await tablesDB().createRow({ databaseId: db, tableId: "chats", rowId: crypto.randomUUID(), data: { sender: uid, recipient: to, text }, permissions });
      return {};
    }
    case "approve":
      return wf.rpcApprove(requireId(b.caseId, "شناسه پرونده نامعتبر است."), b.method, b.dataUrl, b.pos);
    case "reject":
      return wf.rpcReject(requireId(b.caseId, "شناسه پرونده نامعتبر است."), String(b.reason ?? ""));
    case "return":
      return wf.rpcReturn(requireId(b.caseId, "شناسه پرونده نامعتبر است."), String(b.to ?? ""), String(b.reason ?? ""));
    case "stop":
      return wf.rpcStop(requireId(b.caseId, "شناسه پرونده نامعتبر است."), String(b.reason ?? ""));
    case "version":
      return wf.rpcNewVersion(requireId(b.caseId, "شناسه پرونده نامعتبر است."), String(b.name ?? ""), String(b.url ?? ""));
    default:
      throw new ApiError(400, "درخواست نامعتبر است.", "INVALID_REQUEST");
  }
}

export default async ({ req, res, error, log }: any) => {
  const uid = req.headers["x-appwrite-user-id"];
  if (!uid) return res.json({ error: "وارد نشده‌اید.", code: "UNAUTHORIZED" }, 401);
  try {
    init(uid, req.headers["x-appwrite-key"]);
    let body: any;
    try {
      body = JSON.parse(req.bodyText || "{}");
    } catch {
      throw new ApiError(400, "بدنه درخواست نامعتبر است.", "INVALID_JSON");
    }
    if (!body || typeof body !== "object" || typeof body.action !== "string") {
      throw new ApiError(400, "درخواست نامعتبر است.", "INVALID_REQUEST");
    }
    return res.json(await handle(uid, body, log));
  } catch (e: any) {
    const status = e instanceof ApiError ? e.status : 500;
    const code = e instanceof ApiError ? e.code : "ERROR";
    const message = e instanceof ApiError ? e.message : "خطا در انجام عملیات.";
    error(e instanceof ApiError ? `${code}: ${message}` : String(e?.stack || e));
    return res.json({ error: message, code }, status);
  }
};
