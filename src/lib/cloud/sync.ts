import type { CaseFile, AppState, Role, Staff, Slot } from "@/lib/app/model";
import {
  functions,
  tablesDB,
  storage,
  APPWRITE,
  ID,
  Query,
  cloudEnabled,
} from "./client";
import { FILE_EXTENSIONS } from "@/lib/app/files";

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
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.profiles, queries: [Query.orderAsc("$createdAt"), Query.limit(5000)] });
  return (res.rows as unknown as ProfileRow[]).map(mapProfile);
}

export async function setActive(id: string, active: boolean) {
  await call("setActive", { id, active });
}

export const resetPassword = (id: string) => call<{ password: string }>("resetPassword", { id });
export const finishReset = (password: string) => call("finishReset", { password });

/** ایجاد پروفایل پس از ثبت‌نام (معادل handle_new_user) */
export async function createProfileAfterSignup(_userId: string, _username: string, name: string, requestedRole: string) {
  await call("signup", { name, role: requestedRole });
}

// ───────── فایل‌ها ─────────
function mapFiles(c: CaseFile, f: (s: string) => string): CaseFile {
  return {
    ...c,
    originalUrl: c.originalUrl ? f(c.originalUrl) : c.originalUrl,
    versions: c.versions?.map((v) => ({ ...v, url: f(v.url) })),
    attachments: c.attachments?.map((a) => ({ ...a, dataUrl: f(a.dataUrl) })),
    marks: c.marks?.map((m) => (m.dataUrl ? { ...m, dataUrl: f(m.dataUrl) } : m)),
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
  const ext = FILE_EXTENSIONS[blob.type] ?? "bin";
  const file = new File([blob], `${caseId}-${fileId}.${ext}`, {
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
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.cases, queries: [Query.orderDesc("$createdAt"), Query.limit(5000)] });
  const cases = res.rows.map((d: any) => {
    const data = parseJson<CaseFile>(d.data);
    return { ...data, id: data.id || d.$id };
  });
  return localize(cases);
}

export async function fetchNotices(): Promise<Notice[]> {
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: TBL.notices, queries: [Query.orderDesc("$createdAt"), Query.limit(5000)] });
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
export async function upsertCases(cases: CaseFile[], _uid: string) {
  for (const c of cases) await call("saveCase", { case: await toStored(c) });
}

export async function upsertNotices(ns: Notice[], _uid: string) {
  for (const notice of ns) await call("notice", { notice });
}

export async function upsertPolicy(policy: Policy, _uid: string) {
  await call("policy", { policy });
}

// ───────── گردش‌کار: همه‌ی کنترل‌ها در Appwrite Function (functions/kimia-api) ─────────
async function call<T = unknown>(action: string, args: object): Promise<T> {
  const r = await functions().createExecution({ functionId: "kimia-api", body: JSON.stringify({ action, ...args }), async: false });
  let out: any = {};
  try { out = JSON.parse(r.responseBody); } catch { /* empty */ }
  if (r.responseStatusCode !== 200) throw new Error(out.error || "عملیات روی سرور انجام نشد");
  return out as T;
}

export type RpcResult = { case: CaseFile; notice: Notice };

async function rpc(action: string, args: object): Promise<RpcResult> {
  const r = await call<RpcResult>(action, args);
  return { case: (await localize([r.case]))[0], notice: r.notice };
}

export const sendChat = (to: string, text: string) => call("chat", { to, text });
export async function fetchChats() {
  const res = await tablesDB().listRows({ databaseId: DB(), tableId: "chats", queries: [Query.orderDesc("$createdAt"), Query.limit(500)] });
  return (res.rows as any[]).reverse().map((r) => ({ id: r.$id as string, sender: r.sender as string, recipient: r.recipient as string, text: r.text as string, at: r.$createdAt as string }));
}

export const rpcApprove = (caseId: string, method: "stamp" | "sign", dataUrl?: string, pos?: import("../app/placement").Pos) => rpc("approve", { caseId, method, dataUrl, pos });
export const rpcReject = (caseId: string, reason: string) => rpc("reject", { caseId, reason });
export const rpcReturn = (caseId: string, to: string, reason: string) => rpc("return", { caseId, to, reason });
export const rpcStop = (caseId: string, reason: string) => rpc("stop", { caseId, reason });
export async function rpcNewVersion(caseId: string, name: string, url: string) {
  const stored = url.startsWith("data:") ? PFX + (await upload(url, caseId)) : url;
  return rpc("version", { caseId, name, url: stored });
}
