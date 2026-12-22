import type { CaseFile, AppState, Role, Staff, Slot } from "../../src/lib/app/model";
import {
  account,
  tablesDB,
  storage,
  APPWRITE,
  ID,
  Query,
  cloudEnabled,
} from "./client";

const DB = () => APPWRITE.databaseId;
const TBL = APPWRITE.tables;
const BUCKET = APPWRITE.bucketId;
const PFX = "awfile:"; // prefix for stored file ids

const signedToPath = new Map<string, string>();
const uploaded = new Map<string, string>();

type Notice = AppState["notices"][number];
type Policy = AppState["policy"];

function parseJson<T>(value: unknown): T {
  if (typeof value === "string") return JSON.parse(value) as T;
  return value as T;
}
function jsonColumn(value: unknown): string { return JSON.stringify(value); }

// ───────── پروفایل‌ها ─────────
type ProfileRow = {
  $id: string;
  username: string;
  name: string;
  role: string;
  title: string;
  unit: string;
  personnel: string;
  active: boolean;
  created_at?: string;
};

export const mapProfile = (r: ProfileRow): Staff => ({
  id: r.$id,
  name: r.name,
  personnel: r.personnel,
  title: r.title,
  unit: r.unit,
  username: r.username,
  role: r.role as Role,
  active: r.active,
});

export async function fetchProfiles(): Promise<Staff[]> {
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.profiles, queries: [Query.orderAsc("$createdAt"), Query.limit(200)] });
  return (res.rows as unknown as ProfileRow[]).map(mapProfile);
}

export async function setActive(id: string, active: boolean) {
  await tablesDB().updateRow({ databaseId: DB(), tableId: TBL.profiles, rowId: id, data: { active } });
}

/** ایجاد پروفایل پس از ثبت‌نام (معادل handle_new_user) */
export async function createProfileAfterSignup(
  userId: string,
  username: string,
  name: string,
  requestedRole: string,
): Promise<Staff> {
  const existing = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.profiles, queries: [Query.limit(1)] });
  const isFirst = existing.total === 0;

  let role: Role = "sales";
  let title = "کارشناس فروش";
  let unit = "فروش";

  if (isFirst) {
    role = "admin";
    title = "مدیر سیستم";
    unit = "فناوری";
  } else {
    switch (requestedRole) {
      case "salesManager":
        role = "salesManager";
        title = "مدیر فروش";
        unit = "فروش";
        break;
      case "accountant":
        role = "accountant";
        title = "حسابدار";
        unit = "حسابداری";
        break;
      case "finance":
        role = "finance";
        title = "مدیر مالی";
        unit = "مالی";
        break;
      case "ceo":
        role = "ceo";
        title = "مدیرعامل";
        unit = "مدیریت";
        break;
      case "weighbridge":
        role = "weighbridge";
        title = "مسئول باسکول و خروج";
        unit = "لجستیک";
        break;
      case "archive":
        role = "archive";
        title = "مسئول بایگانی فروش";
        unit = "فروش";
        break;
      default:
        role = "sales";
        title = "کارشناس فروش";
        unit = "فروش";
    }
  }

  const personnel = String(2000 + existing.total + 1);
  const doc = await tablesDB().createRow({ databaseId: DB(), tableId: TBL.profiles, rowId: userId, data: {
    username: username.trim().toLowerCase(),
    name: name.trim() || "کاربر",
    role,
    title,
    unit,
    personnel,
    active: isFirst,
    created_at: new Date().toISOString(),
  } });
  return mapProfile(doc as unknown as ProfileRow);
}

// ───────── فایل‌ها ─────────
function mapFiles(c: CaseFile, f: (s: string) => string): CaseFile {
  return {
    ...c,
    originalUrl: c.originalUrl ? f(c.originalUrl) : c.originalUrl,
    versions: c.versions?.map((v) => ({ ...v, url: f(v.url) })),
    attachments: c.attachments?.map((a) => ({ ...a, dataUrl: f(a.dataUrl) })),
  };
}

export async function localize(cases: CaseFile[]): Promise<CaseFile[]> {
  const paths = new Set<string>();
  cases.forEach((c) =>
    mapFiles(c, (s) => {
      if (s.startsWith(PFX)) paths.add(s.slice(PFX.length));
      return s;
    }),
  );
  const urls = new Map<string, string>();
  for (const path of paths) {
    try {
      // getFileView returns a URL that includes project auth context when session is active
      const view = storage().getFileView(BUCKET, path);
      urls.set(path, view.toString());
    } catch {
      /* ignore missing */
    }
  }
  return cases.map((c) =>
    mapFiles(c, (s) => {
      if (!s.startsWith(PFX)) return s;
      const p = s.slice(PFX.length);
      const u = urls.get(p);
      if (!u) return s;
      signedToPath.set(u, p);
      return u;
    }),
  );
}

async function upload(dataUrl: string, caseId: string): Promise<string> {
  const hit = uploaded.get(dataUrl);
  if (hit) return hit;
  const blob = await (await fetch(dataUrl)).blob();
  const fileId = ID.unique();
  const file = new File([blob], `${caseId}-${fileId}`, {
    type: blob.type || "application/octet-stream",
  });
  await storage().createFile(BUCKET, fileId, file);
  uploaded.set(dataUrl, fileId);
  return fileId;
}

async function toStored(c: CaseFile): Promise<CaseFile> {
  const refs = new Map<string, string>();
  const todo: string[] = [];
  mapFiles(c, (s) => {
    if (s.startsWith("data:")) todo.push(s);
    return s;
  });
  for (const s of new Set(todo)) {
    refs.set(s, PFX + (await upload(s, c.id)));
  }
  return mapFiles(c, (s) =>
    refs.get(s) ?? (signedToPath.has(s) ? PFX + signedToPath.get(s)! : s),
  );
}

// ───────── خواندن ─────────
export async function fetchCases(): Promise<CaseFile[]> {
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.cases, queries: [Query.orderDesc("$createdAt"), Query.limit(500)] });
  const cases = res.rows.map((d: any) => {
    const data = parseJson<CaseFile>(d.data);
    return { ...data, id: data.id || d.$id };
  });
  return localize(cases);
}

export async function fetchNotices(): Promise<Notice[]> {
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.notices, queries: [Query.orderDesc("$createdAt"), Query.limit(200)] });
  return res.rows.map((d: any) => parseJson<Notice>(d.data));
}

export async function fetchPolicy(): Promise<Policy | null> {
  try {
    const doc = await tablesDB().getRow({ databaseId: DB(), tableId: TBL.appSettings, rowId: "policy" });
    return doc?.data ? parseJson<Policy>(doc.data) : null;
  } catch {
    return null;
  }
}

// ───────── نوشتن ─────────
export async function upsertCases(cases: CaseFile[], uid: string) {
  for (const c of cases) {
    const stored = await toStored(c);
    const payload = {
      data: jsonColumn(stored),
      updated_by: uid,
      updated_at: new Date().toISOString(),
    };
    try {
      await tablesDB().updateRow({ databaseId: DB(), tableId: TBL.cases, rowId: c.id, data: payload });
    } catch {
      await tablesDB().createRow({ databaseId: DB(), tableId: TBL.cases, rowId: c.id, data: payload });
    }
  }
}

export async function upsertNotices(ns: Notice[], uid: string) {
  for (const n of ns) {
    const payload = { data: jsonColumn(n), updated_by: uid };
    try {
      await tablesDB().updateRow({ databaseId: DB(), tableId: TBL.notices, rowId: n.id, data: payload });
    } catch {
      await tablesDB().createRow({ databaseId: DB(), tableId: TBL.notices, rowId: n.id, data: payload });
    }
  }
}

export async function upsertPolicy(p: Policy, uid: string) {
  const payload = {
    data: jsonColumn(p),
    updated_by: uid,
    updated_at: new Date().toISOString(),
  };
  try {
    await tablesDB().updateRow({ databaseId: DB(), tableId: TBL.appSettings, rowId: "policy", data: payload });
  } catch {
    await tablesDB().createRow({ databaseId: DB(), tableId: TBL.appSettings, rowId: "policy", data: payload });
  }
}

// ───────── گردش‌کار سمت کلاینت؛ برای امنیت عملیاتی باید به Function منتقل شود ─────────
function nowTehran(): string {
  return new Date().toLocaleString("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function roleForStep(step: string): Role | null {
  switch (step) {
    case "sales":
      return "sales";
    case "salesMgr":
      return "salesManager";
    case "accountant":
      return "accountant";
    case "finance":
      return "finance";
    case "ceo":
      return "ceo";
    default:
      return null;
  }
}

function canActOnStep(role: Role, step: string): boolean {
  return role === "admin" || role === roleForStep(step);
}

function approvalPath(needAcc: boolean, needFin: boolean): string[] {
  const path = ["sales", "salesMgr"];
  if (needAcc) path.push("accountant");
  if (needFin) path.push("finance");
  path.push("ceo");
  return path;
}

async function getMyProfile(): Promise<Staff> {
  const me = await account().get();
  const doc = await tablesDB().getRow({ databaseId: DB(), tableId: TBL.profiles, rowId: me.$id });
  const p = mapProfile(doc as unknown as ProfileRow);
  if (!p.active) throw new Error("UNAUTHORIZED");
  return p;
}

async function loadCase(caseId: string): Promise<CaseFile> {
  const doc = await tablesDB().getRow({ databaseId: DB(), tableId: TBL.cases, rowId: caseId });
  const data = parseJson<CaseFile>(doc.data);
  return { ...data, id: data.id || doc.$id };
}

async function saveCase(c: CaseFile, uid: string): Promise<CaseFile> {
  const stored = await toStored(c);
  await tablesDB().updateRow({ databaseId: DB(), tableId: TBL.cases, rowId: c.id, data: {
    data: jsonColumn(stored),
    updated_by: uid,
    updated_at: new Date().toISOString(),
  } });
  const [localized] = await localize([stored]);
  return localized;
}

async function insertNotice(text: string, caseId: string, uid: string): Promise<Notice> {
  const n: Notice = {
    id: "n" + Date.now() + Math.random().toString(36).slice(2, 6),
    text,
    at: nowTehran(),
    caseId,
    read: false,
  };
  await tablesDB().createRow({ databaseId: DB(), tableId: TBL.notices, rowId: n.id, data: {
    data: jsonColumn(n),
    updated_by: uid,
  } });
  return n;
}

export type RpcResult = { case: CaseFile; notice: Notice };

function mapRpcError(msg: string): string {
  if (msg.includes("UNAUTHORIZED")) return "نشست شما منقضی شده است. دوباره وارد شوید.";
  if (msg.includes("FORBIDDEN_ROLE")) return "این عملیات برای نقش شما مجاز نیست.";
  if (msg.includes("CASE_NOT_FOUND")) return "پرونده پیدا نشد.";
  if (msg.includes("CASE_NOT_ACTIONABLE")) return "این پرونده در وضعیت فعلی قابل تغییر نیست.";
  if (msg.includes("REASON_REQUIRED")) return "علت را وارد کنید.";
  if (msg.includes("INVALID_METHOD") || msg.includes("INVALID_SLOT") || msg.includes("INVALID_STEP"))
    return "درخواست نامعتبر است.";
  return "خطای سرور: " + (msg || "عملیات انجام نشد");
}

export async function rpcApprove(
  caseId: string,
  method: "stamp" | "sign",
  dataUrl?: string,
  pos?: import("../../src/lib/app/placement").Pos,
): Promise<RpcResult> {
  try {
    const me = await getMyProfile();
    const c = await loadCase(caseId);

    if (c.rejected || c.stopped || c.step === "done" || c.step === "scale") {
      throw new Error("CASE_NOT_ACTIONABLE");
    }
    if (!canActOnStep(me.role, c.step)) throw new Error("FORBIDDEN_ROLE");
    if (method !== "stamp" && method !== "sign") throw new Error("INVALID_METHOD");

    const path = approvalPath(!!c.needAccountant, !!c.needFinance);
    const idx = path.indexOf(c.step);
    if (idx < 0) throw new Error("INVALID_STEP");
    const nextStep = idx < path.length - 1 ? path[idx + 1] : "scale";

    const now = nowTehran();
    const mark = {
      id: "m" + Date.now(),
      slot: c.step as Slot,
      user: me.name,
      title: me.title,
      at: now,
      method,
      dataUrl,
      pos,
      stale: false,
    };
    const newMarks = (c.marks || []).filter((m) => !(m.slot === c.step && !m.stale)).concat(mark);
    const hist = {
      at: now,
      actor: me.name,
      action: method === "sign" ? "امضای دستی" : "تأیید و مهر",
      note:
        c.step === "sales"
          ? "کارشناس فروش"
          : c.step === "salesMgr"
            ? "مدیر فروش"
            : c.step === "accountant"
              ? "حسابدار"
              : c.step === "finance"
                ? "مدیر مالی"
                : c.step === "ceo"
                  ? "مدیرعامل"
                  : c.step,
    };

    const updated: CaseFile = {
      ...c,
      step: nextStep as any,
      marks: newMarks,
      history: [...(c.history || []), hist],
      returned: false,
    };

    const saved = await saveCase(updated, me.id);
    const notice = await insertNotice(
      `پرونده توسط ${me.name} تأیید شد.`,
      caseId,
      me.id,
    );
    return { case: saved, notice };
  } catch (e) {
    throw new Error(mapRpcError(e instanceof Error ? e.message : String(e)));
  }
}

export async function rpcReject(caseId: string, reason: string): Promise<RpcResult> {
  try {
    const me = await getMyProfile();
    if (reason.trim().length < 2) throw new Error("REASON_REQUIRED");
    const c = await loadCase(caseId);
    if (c.rejected || c.stopped || c.step === "done") throw new Error("CASE_NOT_ACTIONABLE");
    if (!canActOnStep(me.role, c.step) && me.role !== "admin") throw new Error("FORBIDDEN_ROLE");

    const now = nowTehran();
    const hist = { at: now, actor: me.name, action: "رد", note: reason.trim() };
    const updated: CaseFile = {
      ...c,
      rejected: true,
      rejectReason: reason.trim(),
      history: [...(c.history || []), hist],
    };
    const saved = await saveCase(updated, me.id);
    const notice = await insertNotice(`پرونده رد شد: ${reason.trim()}`, caseId, me.id);
    return { case: saved, notice };
  } catch (e) {
    throw new Error(mapRpcError(e instanceof Error ? e.message : String(e)));
  }
}

export async function rpcReturn(caseId: string, toSlot: string, reason: string): Promise<RpcResult> {
  try {
    const me = await getMyProfile();
    if (reason.trim().length < 2) throw new Error("REASON_REQUIRED");
    const c = await loadCase(caseId);
    if (c.rejected || c.stopped || c.step === "done") throw new Error("CASE_NOT_ACTIONABLE");
    if (!canActOnStep(me.role, c.step) && me.role !== "admin") throw new Error("FORBIDDEN_ROLE");

    const validSlots = ["sales", "salesMgr", "accountant", "finance"];
    if (!validSlots.includes(toSlot)) throw new Error("INVALID_SLOT");

    const now = nowTehran();
    const hist = {
      at: now,
      actor: me.name,
      action: "برگشت برای اصلاح",
      note: reason.trim(),
    };
    // invalidate previous marks for steps after toSlot
    const path = approvalPath(!!c.needAccountant, !!c.needFinance);
    const toIdx = path.indexOf(toSlot);
    const newMarks = (c.marks || []).map((m) => {
      const mIdx = path.indexOf(m.slot);
      if (mIdx >= toIdx && !m.stale) return { ...m, stale: true };
      return m;
    });

    const updated: CaseFile = {
      ...c,
      step: toSlot as any,
      returned: true,
      marks: newMarks,
      history: [...(c.history || []), hist],
    };
    const saved = await saveCase(updated, me.id);
    const notice = await insertNotice(
      `پرونده برای اصلاح به مرحله قبل برگشت.`,
      caseId,
      me.id,
    );
    return { case: saved, notice };
  } catch (e) {
    throw new Error(mapRpcError(e instanceof Error ? e.message : String(e)));
  }
}

export async function rpcStop(caseId: string, reason: string): Promise<RpcResult> {
  try {
    const me = await getMyProfile();
    if (reason.trim().length < 2) throw new Error("REASON_REQUIRED");
    if (!["admin", "ceo", "salesManager", "finance"].includes(me.role)) {
      throw new Error("FORBIDDEN_ROLE");
    }
    const c = await loadCase(caseId);
    if (c.rejected || c.stopped || c.step === "done") throw new Error("CASE_NOT_ACTIONABLE");

    const now = nowTehran();
    const hist = { at: now, actor: me.name, action: "توقف", note: reason.trim() };
    const updated: CaseFile = {
      ...c,
      stopped: true,
      history: [...(c.history || []), hist],
    };
    const saved = await saveCase(updated, me.id);
    const notice = await insertNotice("پرونده متوقف شد.", caseId, me.id);
    return { case: saved, notice };
  } catch (e) {
    throw new Error(mapRpcError(e instanceof Error ? e.message : String(e)));
  }
}

export async function rpcNewVersion(
  caseId: string,
  name: string,
  url: string,
): Promise<RpcResult> {
  try {
    const me = await getMyProfile();
    if (!["admin", "sales", "salesManager"].includes(me.role)) throw new Error("FORBIDDEN_ROLE");
    if (!name.trim() || !url.trim()) throw new Error("INVALID_METHOD");

    const c = await loadCase(caseId);
    if (c.rejected || c.stopped || c.step === "done") throw new Error("CASE_NOT_ACTIONABLE");

    let storedUrl = url;
    if (url.startsWith("data:")) {
      const path = await upload(url, caseId);
      storedUrl = PFX + path;
    } else if (signedToPath.has(url)) {
      storedUrl = PFX + signedToPath.get(url)!;
    }

    const now = nowTehran();
    const vers = [...(c.versions || [])];
    if (c.originalName && c.originalUrl) {
      vers.push({
        name: c.originalName,
        url: c.originalUrl,
        at: now,
        by: me.name,
      });
    }
    const hist = {
      at: now,
      actor: me.name,
      action: "نسخه جدید فایل",
      note: `${name} — نسخه قبلی حفظ شد؛ تأییدهای قبلی باطل شد`,
    };

    const updated: CaseFile = {
      ...c,
      versions: vers,
      originalName: name,
      originalUrl: storedUrl,
      step: "sales",
      returned: true,
      rejected: false,
      marks: (c.marks || []).map((m) => ({ ...m, stale: true })),
      history: [...(c.history || []), hist],
    };

    const saved = await saveCase(updated, me.id);
    const notice = await insertNotice("نسخه جدید فایل بارگذاری شد.", caseId, me.id);
    return { case: saved, notice };
  } catch (e) {
    throw new Error(mapRpcError(e instanceof Error ? e.message : String(e)));
  }
}
