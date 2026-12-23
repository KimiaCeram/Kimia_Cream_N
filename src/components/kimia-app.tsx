import { useEffect, useRef, useState, type PointerEvent } from "react";
import { FILE_ACCEPT, fileProblem } from "@/lib/app/files";
import { exportInvoice } from "@/lib/app/export-invoice";
import type { MouseEvent } from "react";
import { reportSaveError, saveFile } from "@/lib/save-file";
import { download, useDocPages } from "@/lib/app/use-doc-pages";
import { detectPaper, FULL_PAGE, slotPos, toQuad, type Pos, type Pt, type Quad } from "@/lib/app/placement";
import { Bell, Eye, EyeOff, FileText, LayoutDashboard, LogOut, Menu, Scale, Search, Settings, Upload, Users, X } from "lucide-react";
import {
  approvalsComplete,
  DEFAULT_POLICY,
  caseStatus,
  nowStamp,
  pathOf,
  SLOT_LABEL,
  SLOT_ROLE,
  type CaseFile,
  type AppState,
  type Mark,
  type Role,
  type Slot,
  type Step,
} from "@/lib/app/model";
import { cloudEnabled as CLOUD } from "@/lib/cloud/client";
import { useCloud } from "@/lib/cloud/use-cloud";
import { SIGNUP_ROLES, validateSignup } from "@/lib/app/accounts";
import { exportCasesCsv, exportCasesXlsx } from "@/lib/export-xlsx";
import { useWeighbridge } from "@/lib/weighbridge/use-weighbridge";

type Page = "dash" | "inbox" | "new" | "cases" | "file" | "scale" | "archive" | "notices" | "reports" | "staff" | "settings";

const NAV: { id: Page; label: string; roles: Role[] }[] = [
  { id: "dash", label: "داشبورد", roles: ["admin", "ceo", "salesManager", "finance", "accountant", "sales", "archive", "weighbridge"] },
  { id: "inbox", label: "کارتابل", roles: ["admin", "ceo", "salesManager", "finance", "accountant", "sales", "archive", "weighbridge"] },
  { id: "new", label: "پرونده جدید", roles: ["admin", "sales", "salesManager"] },
  { id: "cases", label: "پرونده‌ها", roles: ["admin", "ceo", "salesManager", "finance", "accountant", "sales", "archive", "weighbridge"] },
  { id: "scale", label: "باسکول و خروج", roles: ["admin", "weighbridge", "ceo"] },
  { id: "archive", label: "بایگانی فروش", roles: ["admin", "archive", "salesManager", "ceo"] },
  { id: "notices", label: "اعلان‌ها", roles: ["admin", "ceo", "salesManager", "finance", "accountant", "sales", "archive", "weighbridge"] },
  { id: "reports", label: "گزارش‌ها", roles: ["admin", "ceo", "salesManager", "finance"] },
  { id: "staff", label: "کارکنان", roles: ["admin"] },
  { id: "settings", label: "سیاست تأیید", roles: ["admin", "salesManager"] },
];

function canAct(role: Role, c: CaseFile) {
  if (c.rejected || c.stopped || c.step === "done" || c.step === "scale") return false;
  if (role === "admin") return true;
  return SLOT_ROLE[c.step] === role;
}

function canReturn(role: Role) {
  return role === "admin" || role === "ceo" || role === "salesManager" || role === "finance";
}

export function KimiaApp() {
  const [data, setData] = useState<AppState>({ session: null, staff: [], cases: [], notices: [], policy: DEFAULT_POLICY });
  const [page, setPage] = useState<Page>("dash");
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState("");
  const [menu, setMenu] = useState(false);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [rememberUser, setRememberUser] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [reg, setReg] = useState({ name: "", username: "", password: "", confirm: "", role: "sales" as Role });
  const [busy, setBusy] = useState(false);

  const cloud = useCloud(data, setData);

  function ping(text: string, ms = 2200) {
    setToast(text);
    window.setTimeout(() => setToast(""), ms);
  }
  function patch(fn: (d: AppState) => AppState) {
    setData(fn);
  }
  const me = data.staff.find((s) => s.id === data.session) ?? null;
  const meId = me?.id;
  const meRole = me?.role;
  useEffect(() => {
    if (meId) setPage(meRole === "weighbridge" ? "scale" : meRole === "archive" ? "archive" : "dash");
  }, [meId, meRole]);

  function notify(text: string, caseId: string, d: AppState): AppState {
    return { ...d, notices: [{ id: "n" + Date.now(), text, at: nowStamp(), caseId, read: false }, ...d.notices] };
  }
  async function login(username: string, password: string) {
    setBusy(true);
    const r = await cloud.login(username, password);
    setBusy(false);
    if (r.error) ping(r.error, 4000);
    else if (rememberUser) window.localStorage.setItem("kimia-remembered-user", username);
    else window.localStorage.removeItem("kimia-remembered-user");
  }
  useEffect(() => {
    const remembered = window.localStorage.getItem("kimia-remembered-user");
    if (remembered) { setUser(remembered); setRememberUser(true); }
  }, []);
  async function signup() {
    const err = validateSignup(reg);
    if (err) return ping(err);
    setBusy(true);
    const r = await cloud.signup(reg);
    setBusy(false);
    if (r.error) return ping(r.error, 4500);
    setReg({ name: "", username: "", password: "", confirm: "", role: "sales" });
    if (r.info) {
      ping(r.info, 5000);
      setMode("login");
    }
  }

  if (!CLOUD) {
    return <div className="grid min-h-screen place-items-center bg-night px-6 text-center text-sm text-card">اتصال به سرور تنظیم نشده است. با مدیر سیستم تماس بگیرید.</div>;
  }
  if (!cloud.ready) {
    return <div className="grid min-h-screen place-items-center bg-night text-sm text-card">در حال بارگذاری…</div>;
  }

  if (!me) {
    return (
      <div className="login-shell min-h-screen text-ink">
        <div className="login-layout mx-auto grid min-h-screen max-w-6xl items-center gap-8 px-4 py-8 lg:grid-cols-[1.05fr_.95fr]">
          <section className="login-brand relative overflow-hidden rounded-[2rem] p-8 md:p-12">
            <div className="brand-mark mb-8" aria-hidden="true"><span /><span /><span /></div>
            <p className="text-sm font-semibold tracking-wide text-emerald-800">KIMIA CERAM TILE</p>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight md:text-5xl">پنل هوشمند کیمیا سرام</h1>
            <p className="mt-5 max-w-xl text-sm leading-8 text-slate-600 md:text-base">سامانه یکپارچه مدیریت پرونده‌های فروش، حواله‌ها، تأییدها، انبار و گردش اسناد سازمانی</p>
            <div className="mt-10 grid grid-cols-3 gap-3 text-center text-xs text-slate-600">
              <div className="rounded-xl border border-white/80 bg-white/70 p-3">گردش کار شفاف</div>
              <div className="rounded-xl border border-white/80 bg-white/70 p-3">دسترسی امن</div>
              <div className="rounded-xl border border-white/80 bg-white/70 p-3">اسناد یکپارچه</div>
            </div>
          </section>
          <form className="login-card rounded-3xl border border-white/70 bg-white p-6 shadow-2xl md:p-9" onSubmit={(e) => { e.preventDefault(); if (busy) return; if (mode === "login") void login(user.trim(), pass); else void signup(); }}>
            <div className="mb-7">
              <p className="text-xs font-semibold tracking-widest text-emerald-700">KIMIA CERAM TILE</p>
              <h2 className="mt-2 text-2xl font-bold">{mode === "login" ? "ورود به سامانه" : "درخواست ایجاد حساب"}</h2>
              <p className="mt-2 text-sm text-muted">{mode === "login" ? "برای ادامه، اطلاعات حساب سازمانی خود را وارد کنید." : "اطلاعات خود را ثبت کنید تا پس از بررسی مدیر سیستم فعال شود."}</p>
            </div>
            <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 text-sm">
              <button type="button" onClick={() => setMode("login")} className={`rounded-lg py-2.5 ${mode === "login" ? "bg-white font-semibold text-emerald-800 shadow-sm" : "text-slate-500"}`}>ورود</button>
              <button type="button" onClick={() => setMode("signup")} className={`rounded-lg py-2.5 ${mode === "signup" ? "bg-white font-semibold text-emerald-800 shadow-sm" : "text-slate-500"}`}>ثبت‌نام</button>
            </div>
            {mode === "login" ? <>
              <label className="mb-1 block text-xs font-medium text-slate-600">نام کاربری</label>
              <input required value={user} onChange={(e) => setUser(e.target.value)} placeholder="نام کاربری سازمانی" autoComplete="username" dir="ltr" className="mb-4 w-full rounded-xl border border-line bg-slate-50 px-4 py-3 text-left" />
              <label className="mb-1 block text-xs font-medium text-slate-600">رمز عبور</label>
              <div className="relative mb-3"><input required type={showPass ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="رمز عبور" autoComplete="current-password" dir="ltr" className="w-full rounded-xl border border-line bg-slate-50 px-4 py-3 pl-12 text-left"/><button type="button" className="absolute left-3 top-3 text-slate-500" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? "مخفی کردن رمز" : "نمایش رمز"}>{showPass ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
              <label className="mb-5 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={rememberUser} onChange={(e) => setRememberUser(e.target.checked)}/> مرا به خاطر بسپار (فقط نام کاربری)</label>
            </> : <>
              <input required value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} placeholder="نام و نام خانوادگی" autoComplete="name" className="mb-3 w-full rounded-xl border border-line bg-slate-50 px-4 py-3" />
              <input required value={reg.username} onChange={(e) => setReg({ ...reg, username: e.target.value })} placeholder="نام کاربری (انگلیسی)" autoComplete="username" dir="ltr" className="mb-3 w-full rounded-xl border border-line bg-slate-50 px-4 py-3 text-left" />
              <select value={reg.role} onChange={(e) => setReg({ ...reg, role: e.target.value as Role })} className="mb-3 w-full rounded-xl border border-line bg-slate-50 px-4 py-3">{SIGNUP_ROLES.map((r) => <option key={r.role} value={r.role}>{r.title}</option>)}</select>
              <input type="password" minLength={8} required value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} placeholder="رمز عبور (حداقل ۸ کاراکتر)" autoComplete="new-password" dir="ltr" className="mb-3 w-full rounded-xl border border-line bg-slate-50 px-4 py-3 text-left" />
              <input type="password" minLength={8} required value={reg.confirm} onChange={(e) => setReg({ ...reg, confirm: e.target.value })} placeholder="تکرار رمز عبور" autoComplete="new-password" dir="ltr" className="mb-4 w-full rounded-xl border border-line bg-slate-50 px-4 py-3 text-left" />
            </>}
            <button disabled={busy} className="w-full rounded-xl bg-emerald-800 py-3.5 font-semibold text-white shadow-lg shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-700 disabled:opacity-60" type="submit">{busy ? "در حال بررسی…" : mode === "login" ? "ورود امن به سامانه" : "ارسال درخواست ثبت‌نام"}</button>
            <p className="mt-4 text-center text-xs leading-6 text-muted">{mode === "signup" ? "حساب جدید پس از تأیید مدیر سیستم فعال می‌شود." : "دسترسی شما بر اساس نقش سازمانی و مجوزهای تعریف‌شده کنترل می‌شود."}</p>
          </form>
        </div>
        {toast && <div role="status" className="fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-xl bg-white px-4 py-3 text-center text-sm text-ink shadow-xl">{toast}</div>}
      </div>
    );
  }

  const who = me;
  const nav = NAV.filter((n) => n.roles.includes(who.role));
  const open = data.cases.find((c) => c.id === openId) ?? null;
  const needle = q.trim().toLocaleLowerCase();
  const visible = data.cases.filter((c) => !needle || `${c.id} ${c.note} ${c.originalName} ${c.createdBy} ${c.history.map((h) => `${h.actor} ${h.action} ${h.note}`).join(" ")}`.toLocaleLowerCase().includes(needle));

  function go(p: Page, id?: string) {
    if (id) setOpenId(id);
    setPage(p);
    setMenu(false);
  }

  function updateCase(id: string, fn: (c: CaseFile) => CaseFile, note: string) {
    patch((d) => notify(note, id, { ...d, cases: d.cases.map((c) => (c.id === id ? fn(c) : c)) }));
  }

  async function approve(id: string, method: "stamp" | "sign", dataUrl?: string, pos?: Pos) {
    const c = data.cases.find((x) => x.id === id);
    if (!c || !canAct(who.role, c)) return ping("این مرحله برای نقش شما نیست");

    // مسیر امن: منطق و کنترل دسترسی در سرور
    if (CLOUD) {
      setBusy(true);
      const r = await cloud.secureApprove(id, method, dataUrl, pos);
      setBusy(false);
      if (r.error) return ping(r.error, 4000);
      // اعلان توسط سرور ساخته و از طریق applyRpc اعمال شده
      ping("تأیید ثبت شد");
      return;
    }

    // مسیر آفلاین / بدون ابر (منطق قبلی)
    const slot = c.step as Slot;
    const path = pathOf(c);
    const idx = path.indexOf(slot);
    const next: Step = idx < path.length - 1 ? path[idx + 1] : "scale";
    const mark: Mark = {
      id: "m" + Date.now(),
      slot,
      user: who.name,
      title: who.title,
      at: nowStamp(),
      method,
      dataUrl,
      pos,
      stale: false,
    };
    updateCase(
      id,
      (row) => ({
        ...row,
        step: next,
        returned: false,
        marks: [...row.marks.filter((m) => !(m.slot === slot && !m.stale)), mark],
        history: [...row.history, { at: nowStamp(), actor: who.name, action: method === "sign" ? "امضای دستی" : "تأیید و مهر", note: SLOT_LABEL[slot] }],
      }),
      next === "scale" ? "تأییدها کامل شد و پرونده به باسکول و بایگانی رفت." : "پرونده به مرحله بعد رفت.",
    );
    ping("تأیید ثبت شد");
  }

  async function newVersion(id: string, name: string, url: string) {
    if (CLOUD) {
      setBusy(true);
      const r = await cloud.secureNewVersion(id, name, url);
      setBusy(false);
      if (r.error) return ping(r.error, 4000);
      ping("نسخه جدید ثبت شد");
      return;
    }
    updateCase(
      id,
      (c) => ({
        ...c,
        versions: [...(c.versions ?? []), { name: c.originalName, url: c.originalUrl, at: nowStamp(), by: who.name }],
        originalName: name,
        originalUrl: url,
        step: "sales",
        returned: true,
        rejected: false,
        marks: c.marks.map((m) => ({ ...m, stale: true })),
        history: [...c.history, { at: nowStamp(), actor: who.name, action: "نسخه جدید فایل", note: `${name} — نسخه قبلی حفظ شد؛ تأییدهای قبلی باطل شد` }],
      }),
      "نسخه جدید فایل بارگذاری شد.",
    );
  }

  async function reject(id: string) {
    const reason = window.prompt("علت رد") ?? "";
    if (!reason.trim()) return;

    if (CLOUD) {
      setBusy(true);
      const r = await cloud.secureReject(id, reason.trim());
      setBusy(false);
      if (r.error) return ping(r.error, 4000);
      ping("پرونده رد شد");
      return;
    }

    updateCase(
      id,
      (c) => ({
        ...c,
        rejected: true,
        rejectReason: reason.trim(),
        history: [...c.history, { at: nowStamp(), actor: who.name, action: "رد", note: reason.trim() }],
      }),
      "پرونده رد شد.",
    );
  }

  async function sendBack(id: string, to: Slot, reason: string) {
    if (!canReturn(who.role)) return ping("مجوز برگشت ندارید");

    if (CLOUD) {
      setBusy(true);
      const r = await cloud.secureReturn(id, to, reason);
      setBusy(false);
      if (r.error) return ping(r.error, 4000);
      ping("برگشت ثبت شد. تأییدهای قبلی حذف نشدند.");
      return;
    }

    updateCase(
      id,
      (c) => {
        const path = pathOf(c);
        const cut = path.indexOf(to);
        return {
          ...c,
          step: to,
          returned: true,
          rejected: false,
          stopped: false,
          marks: c.marks.map((m) => ({ ...m, stale: path.indexOf(m.slot) > cut ? true : m.stale })),
          history: [...c.history, { at: nowStamp(), actor: who.name, action: "برگشت برای اصلاح", note: `${SLOT_LABEL[to]} — ${reason}` }],
        };
      },
      "پرونده برای اصلاح برگشت داده شد.",
    );
    ping("برگشت ثبت شد. تأییدهای قبلی حذف نشدند.");
  }

  function refer(id: string, to: Slot, reason: string) {
    // ارجاع هنوز فقط سمت کلاینت است (کم‌حساس‌تر)
    updateCase(
      id,
      (c) => ({
        ...c,
        step: to,
        history: [...c.history, { at: nowStamp(), actor: who.name, action: "ارجاع", note: `${SLOT_LABEL[to]} — ${reason}` }],
      }),
      "پرونده ارجاع شد.",
    );
  }

  async function stop(id: string) {
    const reason = window.prompt("علت توقف") ?? "";
    if (!reason.trim()) return;

    if (CLOUD) {
      setBusy(true);
      const r = await cloud.secureStop(id, reason.trim());
      setBusy(false);
      if (r.error) return ping(r.error, 4000);
      ping("پرونده متوقف شد");
      return;
    }

    updateCase(id, (c) => ({ ...c, stopped: true, history: [...c.history, { at: nowStamp(), actor: who.name, action: "توقف", note: reason.trim() }] }), "پرونده متوقف شد.");
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="app-shell flex min-h-screen">
        <aside className={`app-sidebar no-print fixed inset-y-0 z-20 w-64 text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 ${menu ? "translate-x-0" : "translate-x-full md:translate-x-0"}`}>
          <div className="sidebar-brand flex items-center justify-between border-b border-white/10 px-5 py-5">
            <div className="flex items-center gap-3"><div className="brand-mark brand-mark-small" aria-hidden="true"><span /><span /><span /></div><div><div className="font-bold">کیمیا سرام</div><div className="text-[10px] tracking-widest text-emerald-100/70">KIMIA CERAM TILE</div></div></div>
            <button className="md:hidden" type="button" onClick={() => setMenu(false)} aria-label="بستن"><X size={18} /></button>
          </div>
          <div className="px-5 py-4"><div className="text-xs text-emerald-100/60">حساب کاربری</div><div className="mt-1 font-semibold">{who.name}</div><div className="text-xs text-emerald-100/70">{who.title}</div></div>
          <nav className="space-y-1 px-3 pb-5">
            <div className="px-3 pb-2 pt-1 text-[10px] font-semibold tracking-widest text-emerald-100/50">فضای کاری</div>
            {nav.filter((n) => ["dash", "inbox", "new", "cases"].includes(n.id)).map((item) => <button key={item.id} type="button" onClick={() => go(item.id)} className={`sidebar-link flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm ${page === item.id ? "active" : ""}`}><Icon id={item.id} />{item.label}</button>)}
            <div className="px-3 pb-2 pt-5 text-[10px] font-semibold tracking-widest text-emerald-100/50">عملیات و اسناد</div>
            {nav.filter((n) => ["scale", "archive", "notices"].includes(n.id)).map((item) => <button key={item.id} type="button" onClick={() => go(item.id)} className={`sidebar-link flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm ${page === item.id ? "active" : ""}`}><Icon id={item.id} />{item.label}</button>)}
            <div className="px-3 pb-2 pt-5 text-[10px] font-semibold tracking-widest text-emerald-100/50">مدیریت سامانه</div>
            {nav.filter((n) => ["reports", "staff", "settings"].includes(n.id)).map((item) => <button key={item.id} type="button" onClick={() => go(item.id)} className={`sidebar-link flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm ${page === item.id ? "active" : ""}`}><Icon id={item.id} />{item.label}</button>)}
          </nav>
          <div className="absolute inset-x-3 bottom-4 border-t border-white/10 pt-3"><button type="button" className="sidebar-link flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm" onClick={() => void cloud.logout()}><LogOut size={16}/> خروج امن از سامانه</button></div>
        </aside>
        {menu && <button className="fixed inset-0 z-10 bg-slate-950/50 backdrop-blur-sm md:hidden" aria-label="بستن" onClick={() => setMenu(false)} />}
        <div className="min-w-0 flex-1">
          <header className="app-header no-print sticky top-0 z-10 flex items-center gap-3 border-b border-line px-4 py-3 md:px-7">
            <button type="button" className="rounded-lg p-2 hover:bg-slate-100 md:hidden" onClick={() => setMenu(true)} aria-label="منو"><Menu /></button>
            <div className="min-w-0"><div className="text-[10px] font-semibold tracking-widest text-emerald-700">KIMIA CERAM TILE</div><h1 className="truncate text-base font-bold md:text-lg">{page === "file" ? "جزئیات پرونده" : nav.find((n) => n.id === page)?.label}</h1></div>
            <div className="relative mr-auto w-full max-w-md"><Search className="pointer-events-none absolute top-3 right-3 text-muted" size={16}/><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجو در شماره، توضیحات، نام فایل و سوابق…" className="w-full rounded-xl border border-line bg-slate-50 py-2.5 pr-10 pl-3 text-sm" /></div>
            <button type="button" onClick={() => go("notices")} aria-label="اعلان‌ها" className="relative rounded-xl border border-line bg-white p-2.5 text-slate-700 shadow-sm"><Bell size={18}/>{data.notices.some((n) => !n.read) && <span className="absolute -top-1 -left-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white"/>}</button>
          </header>
          <main className="page-in mx-auto w-full max-w-[1600px] p-4 md:p-7">
            {page === "dash" && <Dash cases={data.cases} role={who.role} currentUser={who.name} onOpen={(id) => go("file", id)} />}
            {page === "inbox" && <List rows={data.cases.filter((c) => canAct(who.role, c) || (who.role === "weighbridge" && c.step === "scale" && !c.rejected && !c.stopped) || (who.role === "sales" && (c.rejected || c.returned)))} onOpen={(id) => go("file", id)} />}
            {page === "new" && <NewCase policy={data.policy} canOverride={who.role === "admin" || who.role === "salesManager"} onCreate={(item) => { const row: CaseFile = { ...item, id: "PR-1404-" + String(600 + data.cases.length), createdAt: nowStamp(), createdBy: who.name, step: "sales", rejected: false, rejectReason: "", returned: false, stopped: false, history: [{ at: nowStamp(), actor: who.name, action: "بارگذاری تصویر حواله", note: item.originalName }], marks: [], attachments: [], messages: [], exit: null }; patch((d) => notify("پرونده " + row.id + " ساخته شد.", row.id, { ...d, cases: [row, ...d.cases] })); ping("پرونده ساخته شد."); go("file", row.id); }} />}
            {page === "cases" && <List rows={visible} onOpen={(id) => go("file", id)} />}
            {page === "file" && open && <CaseView c={open} role={who.role} actor={who.name} title={who.title} key={open.id} onApprove={(method, url, pos) => approve(open.id, method, url, pos)} onReject={() => reject(open.id)} onBack={(to, reason) => sendBack(open.id, to, reason)} onRefer={(to, reason) => refer(open.id, to, reason)} onStop={() => stop(open.id)} onMessage={(text) => updateCase(open.id, (c) => ({ ...c, messages: [...c.messages, { id: "m" + Date.now(), who: who.name, at: nowStamp(), text }] }), "پیام جدید در پرونده")} onNewVersion={(name, url) => newVersion(open.id, name, url)} onAttach={(file) => updateCase(open.id, (c) => ({ ...c, attachments: [...c.attachments, file] }), "پیوست اضافه شد")} />}
            {page === "scale" && <ScaleBoard rows={data.cases.filter((c) => c.step === "scale" || c.step === "done")} can={who.role === "admin" || who.role === "weighbridge"} onSave={(id, exit) => { const c = data.cases.find((x) => x.id === id); if (!c || c.step !== "scale" || c.rejected || c.stopped || c.returned || !approvalsComplete(c)) return ping("خروج مجاز نیست؛ تأییدهای الزامی کامل نیست."); updateCase(id, (row) => ({ ...row, step: "done", exit: { ...exit, operator: who.name }, history: [...row.history, { at: nowStamp(), actor: who.name, action: "تأیید خروج", note: String(exit.gross - exit.tare) }] }), "خروج تکمیل شد و در بایگانی ماند."); ping("خروج ثبت شد"); }} />}
            {page === "archive" && <List rows={data.cases.filter((c) => (c.step === "scale" || c.step === "done") && (!q || c.id.includes(q)))} onOpen={(id) => go("file", id)} />}
            {page === "notices" && <section className="overflow-hidden rounded-2xl border border-line bg-card">{data.notices.map((n) => <button key={n.id} type="button" className="block w-full border-b border-line px-4 py-4 text-right transition hover:bg-slate-50" onClick={() => { patch((d) => ({ ...d, notices: d.notices.map((x) => (x.id === n.id ? { ...x, read: true } : x)) })); if (n.caseId) go("file", n.caseId); }}><div className={n.read ? "text-muted" : "font-semibold"}>{n.text}</div><div className="mt-1 text-xs text-muted">{n.at}</div></button>)}</section>}
            {page === "reports" && <Reports cases={visible} />}
            {page === "staff" && <StaffTable staff={data.staff} onToggle={(id) => patch((d) => ({ ...d, staff: d.staff.map((s) => (s.id === id ? { ...s, active: !s.active } : s)) }))} />}
            {page === "settings" && <PolicyEditor policy={data.policy} onChange={(policy) => { patch((d) => ({ ...d, policy })); ping("سیاست پیش‌فرض ذخیره شد. پرونده‌های قبلی عوض نشدند."); }} />}
          </main>
        </div>
      </div>
      {cloud.syncError && <div className="no-print fixed top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-bad px-4 py-1.5 text-xs text-card">ارسال به سرور ناموفق بود؛ دوباره تلاش می‌شود.</div>}
      {toast && <div className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-night px-4 py-2 text-sm text-card">{toast}</div>}
    </div>
  );
}

function Icon({ id }: { id: Page }) {
  const common = { size: 16 };
  if (id === "new") return <Upload {...common} />;
  if (id === "scale") return <Scale {...common} />;
  if (id === "staff") return <Users {...common} />;
  if (id === "settings") return <Settings {...common} />;
  if (id === "notices") return <Bell {...common} />;
  if (id === "cases" || id === "archive" || id === "file") return <FileText {...common} />;
  return <LayoutDashboard {...common} />;
}

function Dash({ cases, role, currentUser, onOpen }: { cases: CaseFile[]; role: Role; currentUser: string; onOpen: (id: string) => void }) {
  const actionable = cases.filter((c) => canAct(role, c));
  const waiting = cases.filter((c) => !c.rejected && !c.stopped && c.step !== "done" && c.step !== "scale").length;
  const cards = role === "weighbridge" ? [["آماده توزین", String(cases.filter((c) => c.step === "scale").length)], ["خروج تکمیل‌شده", String(cases.filter((c) => c.step === "done").length)]]
    : role === "archive" ? [["در انتظار بایگانی", String(cases.filter((c) => c.step === "scale").length)], ["بایگانی‌شده", String(cases.filter((c) => c.step === "done").length)]]
    : role === "sales" ? [["پرونده‌های من", String(cases.filter((c) => c.createdBy === currentUser).length)], ["نیازمند اقدام من", String(actionable.length)], ["برگشتی برای اصلاح", String(cases.filter((c) => c.returned && !c.rejected).length)]]
    : role === "accountant" || role === "finance" || role === "ceo" ? [["در انتظار بررسی من", String(actionable.length)], ["کل پرونده‌های در جریان", String(waiting)], ["تکمیل‌شده", String(cases.filter((c) => c.step === "done").length)]]
    : [["کل پرونده‌ها", String(cases.length)], ["در انتظار تأیید", String(waiting)], ["برگشتی", String(cases.filter((c) => c.returned).length)], ["آماده باسکول", String(cases.filter((c) => c.step === "scale").length)], ["خروج تکمیل", String(cases.filter((c) => c.step === "done").length)], ["رد شده", String(cases.filter((c) => c.rejected).length)]];
  const title = role === "sales" ? "میز کار کارشناس فروش" : role === "salesManager" ? "میز کار مدیر فروش" : role === "accountant" ? "میز کار حسابداری فروش" : role === "finance" ? "میز کار امور مالی" : role === "ceo" ? "نمای مدیریتی مدیرعامل" : role === "weighbridge" ? "میز کار باسکول" : role === "archive" ? "میز کار بایگانی" : "مرکز کنترل مدیریت سیستم";
  const pending = role === "weighbridge" ? cases.filter((c) => c.step === "scale") : role === "archive" ? cases.filter((c) => c.step === "scale" || c.step === "done") : actionable.length ? actionable : cases.filter((c) => !c.rejected && !c.stopped && c.step !== "done");
  return <div className="space-y-6">
    <section className="dashboard-hero rounded-2xl p-5 md:p-7"><div className="max-w-2xl"><div className="text-xs font-semibold tracking-widest text-emerald-700">KIMIA CERAM TILE · WORKSPACE</div><h2 className="mt-2 text-2xl font-bold md:text-3xl">{title}</h2><p className="mt-2 text-sm leading-7 text-slate-600">خلاصه وضعیت کارها و پرونده‌هایی که در این مرحله به رسیدگی نیاز دارند.</p></div></section>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards.map(([label, value], i) => <div key={label} className={`metric-card metric-${i % 4} rounded-2xl border border-line bg-white p-4`}><div className="text-sm text-muted">{label}</div><div className="mt-2 text-3xl font-bold tracking-tight">{value}</div></div>)}</div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
      <section className="overflow-hidden rounded-2xl border border-line bg-white"><div className="flex items-center justify-between border-b border-line px-5 py-4"><div><h3 className="font-bold">{role === "weighbridge" ? "پرونده‌های آماده توزین" : role === "archive" ? "پرونده‌های آماده بایگانی" : "کارهای نیازمند رسیدگی"}</h3><p className="mt-1 text-xs text-muted">اولویت با مواردی است که در مرحله کاری شما قرار دارند.</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{pending.length} مورد</span></div>{pending.length ? <List rows={pending.slice(0, 7)} onOpen={onOpen}/> : <div className="p-8 text-center text-sm text-muted">در حال حاضر کاری برای رسیدگی وجود ندارد.</div>}</section>
      <section className="rounded-2xl border border-line bg-white p-5"><h3 className="font-bold">نمای کلی گردش پرونده</h3><div className="mt-5 space-y-4">{[["در انتظار تأیید", waiting], ["برگشتی برای اصلاح", cases.filter((c) => c.returned && !c.rejected).length], ["آماده باسکول", cases.filter((c) => c.step === "scale").length], ["خروج تکمیل‌شده", cases.filter((c) => c.step === "done").length]].map(([label, value]) => <div key={String(label)}><div className="mb-1 flex justify-between text-sm"><span>{label}</span><b>{value}</b></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${cases.length ? Math.min(100, Number(value) / cases.length * 100) : 0}%` }}/></div></div>)}</div><p className="mt-5 border-t border-line pt-4 text-xs leading-6 text-muted">اطلاعات این بخش از پرونده‌های ثبت‌شده در سامانه محاسبه می‌شود.</p></section>
    </div>
  </div>;
}

function List({ rows, onOpen }: { rows: CaseFile[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="rounded-2xl border border-line bg-card p-4 text-sm text-muted">موردی در این فهرست نیست.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card">
      <table className="w-full text-sm">
        <thead className="text-muted">
          <tr>
            {["پرونده", "نوع", "وضعیت", "سیاست مالی", ""].map((h) => (
              <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="border-t border-line">
              <td className="px-3 py-2 font-medium">{c.id}</td>
              <td className="px-3 py-2">{c.route === "export" ? "صادراتی" : "عادی"}</td>
              <td className="px-3 py-2">{caseStatus(c)}</td>
              <td className="px-3 py-2 text-xs text-muted">{c.needAccountant ? "حسابدار" : "بدون حسابدار"} / {c.needFinance ? "مالی" : "بدون مالی"}</td>
              <td className="px-3 py-2"><button type="button" className="text-clay" onClick={() => onOpen(c.id)}>باز کردن</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NewCase({
  policy,
  canOverride,
  onCreate,
}: {
  policy: AppState["policy"];
  canOverride: boolean;
  onCreate: (c: Pick<CaseFile, "route" | "needAccountant" | "needFinance" | "policyNote" | "note" | "originalName" | "originalUrl">) => void;
}) {
  const [route, setRoute] = useState<"normal" | "export">("normal");
  const defaults = route === "export" ? policy.export : policy.normal;
  const [acc, setAcc] = useState(defaults.accountant);
  const [fin, setFin] = useState(defaults.finance);
  const [note, setNote] = useState("");
  const [policyNote, setPolicyNote] = useState("");
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  useEffect(() => {
    setAcc(defaults.accountant);
    setFin(defaults.finance);
  }, [defaults.accountant, defaults.finance]);
  return (
    <form
      className="max-w-xl space-y-3 rounded-2xl border border-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        onCreate({
          route,
          needAccountant: canOverride ? acc : defaults.accountant,
          needFinance: canOverride ? fin : defaults.finance,
          policyNote,
          note,
          originalName: file.name,
          originalUrl: file.url,
        });
      }}
    >
      <h2 className="font-semibold">ایجاد پرونده جدید حواله</h2>
      <p className="text-sm text-muted">کارشناس فروش و مدیر سیستم می‌توانند تصویر، اسکرین‌شات یا PDF حواله صادرشده را بارگذاری کنند. پس از ثبت، اولین مرحله مهر یا امضای کارشناس فروش است. قیمت و مشخصات مشتری دوباره پرسیده نمی‌شود.</p>
      <input
        required
        type="file"
        accept={FILE_ACCEPT}
        capture="environment"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const problem = fileProblem(f.type, f.size);
              if (problem) return window.alert(problem);
          const reader = new FileReader();
          reader.onload = () => setFile({ name: f.name, url: String(reader.result) });
          reader.readAsDataURL(f);
        }}
      />
      {file?.url.startsWith("data:image") && <img src={file.url} alt="پیش‌نمایش" className="max-h-48 rounded border border-line" />}
      <label className="block text-sm">نوع حواله
        <select value={route} onChange={(e) => setRoute(e.target.value as "normal" | "export")} className="mt-1 w-full rounded-lg border border-line px-2 py-2">
          <option value="normal">عادی</option>
          <option value="export">صادراتی</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canOverride ? acc : defaults.accountant} disabled={!canOverride} onChange={(e) => setAcc(e.target.checked)} /> تأیید حسابدار لازم است</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canOverride ? fin : defaults.finance} disabled={!canOverride} onChange={(e) => setFin(e.target.checked)} /> تأیید مدیر مالی لازم است</label>
      {canOverride && <input value={policyNote} onChange={(e) => setPolicyNote(e.target.value)} placeholder="علت تغییر مسیر، اگر با پیش‌فرض فرق دارد" className="w-full rounded-lg border border-line px-3 py-2 text-sm" />}
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح اختیاری" className="w-full rounded-lg border border-line px-3 py-2 text-sm" />
      <button className="rounded-lg bg-clay px-4 py-2 text-sm text-card" type="submit">ثبت پرونده</button>
    </form>
  );
}

function CaseView(props: {
  c: CaseFile;
  role: Role;
  actor: string;
  title: string;
  onApprove: (method: "stamp" | "sign", dataUrl?: string, pos?: Pos) => void;
  onReject: () => void;
  onBack: (to: Slot, reason: string) => void;
  onRefer: (to: Slot, reason: string) => void;
  onStop: () => void;
  onMessage: (t: string) => void;
  onAttach: (f: { name: string; dataUrl: string }) => void;
  onNewVersion: (name: string, url: string) => void;
}) {
  const { c } = props;
  const [to, setTo] = useState<Slot>("sales");
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [zoom, setZoom] = useState(1);
  const [vi, setVi] = useState(-1);
  const [full, setFull] = useState(false);
  const act = canAct(props.role, c);
  const olds = c.versions ?? [];
  const shown = vi >= 0 && olds[vi] ? olds[vi] : { name: c.originalName, url: c.originalUrl };
  const shownUrl = shown.url;
  const shownName = shown.name;
  const doc = useDocPages(shownUrl, shownName);
  const page = doc.pages[doc.pages.length - 1];
  // PDF که به تصویر تبدیل نشد، مثل قبل نمایش داده می‌شود
  const rawPdf = doc.status === "failed" && doc.pdf;
  const [kind, setKind] = useState<"sign" | "stamp" | null>(null);
  const [quad, setQuad] = useState<Quad>(FULL_PAGE);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [picks, setPicks] = useState<Pt[] | null>(null);
  const target = doc.status !== "loading" && !rawPdf && vi < 0 && act ? slotPos(c.step as Slot, quad, size.w, size.h) : undefined;

  function onImage(img: HTMLImageElement) {
    const w = 400;
    const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, w, h);
    setSize({ w: img.naturalWidth, h: img.naturalHeight });
    try {
      setQuad(detectPaper(ctx.getImageData(0, 0, w, h).data, w, h));
    } catch {
      setQuad(FULL_PAGE); // تصویر از دامنه‌ی دیگر خوانده نمی‌شود
    }
  }

  const signed = vi < 0 && !c.rejected && !c.stopped && (c.step === "scale" || c.step === "done") && approvalsComplete(c);
  function saveSigned(format: "pdf" | "png") {
    exportInvoice(doc.pages, marks, quad, format)
      .then((b) => saveFile(b, `${c.id}-signed.${format}`))
      .catch(reportSaveError);
  }

  function approveAs(method: "sign" | "stamp", url?: string) {
    setKind(null);
    props.onApprove(method, url, target);
  }

  function pickCorner(e: MouseEvent<HTMLDivElement>) {
    if (!picks) return;
    const r = e.currentTarget.getBoundingClientRect();
    const next = [...picks, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }];
    if (next.length < 4) return setPicks(next);
    setQuad(toQuad(next));
    setPicks(null);
  }

  const marks = vi < 0 ? c.marks.filter((m) => !m.stale) : [];
  const markBody = (m: Mark) =>
    m.method === "sign" && m.dataUrl ? (
      <div className="flex h-full w-full flex-col items-center">
        <img src={m.dataUrl} alt={`امضای ${m.user}`} className="min-h-0 w-full flex-1 object-contain mix-blend-multiply" />
        <span className="whitespace-nowrap font-semibold" style={{ fontSize: "min(15cqh, 9cqw)", color: "#10246b" }}>{m.at}</span>
      </div>
    ) : (
      <div className="stamp">
        تأیید شد
        <b>{m.user}</b>
        <span>{m.title}</span>
        <span>{m.at}</span>
      </div>
    );
  const boxStyle = (p: Pos) => ({
    left: `${p.x * 100}%`,
    top: `${p.y * 100}%`,
    width: `${p.w * 100}%`,
    height: `${p.h * 100}%`,
    transform: `translate(-50%, -50%) rotate(${p.r}deg)`,
    containerType: "size" as const,
  });
  const canReplace = (props.role === "sales" || props.role === "admin") && !c.stopped && c.step !== "scale" && c.step !== "done";
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="rounded-2xl border border-line bg-card p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{c.id}</h2>
            <p className="text-xs text-muted">{c.route === "export" ? "صادراتی" : "عادی"} — {caseStatus(c)} — {shownName}{vi >= 0 ? " (نسخه قدیمی)" : ""}</p>
          </div>
          <div className="no-print flex flex-wrap gap-2 text-xs">
            <button type="button" className="rounded bg-paper px-2 py-1" onClick={() => setZoom((z) => Math.min(2, z + 0.25))}>بزرگ</button>
            <button type="button" className="rounded bg-paper px-2 py-1" onClick={() => setZoom((z) => Math.max(0.6, z - 0.25))}>کوچک</button>
            <button type="button" className="rounded bg-paper px-2 py-1" onClick={() => setFull(true)}>تمام‌صفحه</button>
            <button type="button" className="rounded bg-paper px-2 py-1" onClick={() => download(shownUrl).then((b) => saveFile(b, shownName)).catch(reportSaveError)}>دانلود اصل</button>
            {signed && doc.status === "ready" && !rawPdf && (["pdf", "png"] as const).map((f) => (
              <button key={f} type="button" className="rounded bg-clay px-2 py-1 text-card" onClick={() => saveSigned(f)}>{f === "pdf" ? "دانلود امضاشده (PDF)" : "دانلود امضاشده (PNG)"}</button>
            ))}
          </div>
        </div>
        {doc.status === "loading" ? (
          <p className="bg-paper p-6 text-center text-sm text-muted">در حال آماده‌سازی فایل…</p>
        ) : rawPdf ? (
          <div className="relative bg-paper">
            <iframe title="pdf" src={shownUrl} className="h-[70vh] w-full" />
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-2">
              {marks.map((m) => (
                <div key={m.id} className="h-24 w-24" style={{ containerType: "size" }}>{markBody(m)}</div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="max-w-full overflow-auto bg-paper" dir="ltr">
              {doc.pages.slice(0, -1).map((p, i) => (
                <img key={i} src={p} alt={`صفحه ${i + 1}`} className="mb-2 block" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} />
              ))}
              <div className={`relative ${picks ? "cursor-crosshair" : ""}`} style={{ width: `${zoom * 100}%` }} onClick={pickCorner}>
                <img src={page} alt="تصویر اصلی حواله" className="block w-full" onLoad={(e) => onImage(e.currentTarget)} />
                {marks.map((m) => (
                  <div key={m.id} dir="rtl" className="pointer-events-none absolute" style={boxStyle(m.pos ?? slotPos(m.slot, quad, size.w, size.h))}>
                    {markBody(m)}
                  </div>
                ))}
                {target && <div className="no-print pointer-events-none absolute border-2 border-dashed border-clay" style={boxStyle(target)} />}
              </div>
            </div>
            {act && vi < 0 && (
              <button type="button" className="no-print mt-2 rounded bg-paper px-2 py-1 text-xs" onClick={() => setPicks(picks ? null : [])}>
                {picks ? `روی گوشه‌های برگه بزنید (${picks.length} از ۴) — انصراف` : "کادر نقطه‌چین جابه‌جاست؟ تنظیم گوشه‌های برگه"}
              </button>
            )}
          </>
        )}
        <div className="no-print mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span>نسخه‌ها:</span>
          {olds.map((v, i) => (
            <button key={i} type="button" className={`rounded px-2 py-1 ${vi === i ? "bg-clay text-card" : "bg-paper"}`} onClick={() => setVi(i)} title={`${v.by} — ${v.at}`}>نسخه {i + 1}</button>
          ))}
          <button type="button" className={`rounded px-2 py-1 ${vi === -1 ? "bg-clay text-card" : "bg-paper"}`} onClick={() => setVi(-1)}>نسخه {olds.length + 1} (فعلی)</button>
          {canReplace && (
            <label className="cursor-pointer rounded bg-paper px-2 py-1">
              بارگذاری نسخه جدید
              <input
                type="file"
                accept={FILE_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const problem = fileProblem(f.type, f.size);
                  if (problem) return window.alert(problem);
                  const reader = new FileReader();
                  reader.onload = () => {
                    props.onNewVersion(f.name, String(reader.result));
                    setVi(-1);
                  };
                  reader.readAsDataURL(f);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">فایل اصلی تغییر نمی‌کند. امضا و مهر روی یک لایه جدا نمایش داده می‌شوند.</p>
      </section>
      <aside className="space-y-3">
        <section className="rounded-2xl border border-line bg-card p-3 text-sm">
          <ol className="space-y-2">
            {pathOf(c).map((s) => {
              const fresh = c.marks.some((m) => m.slot === s && !m.stale);
              const stale = c.marks.some((m) => m.slot === s && m.stale);
              return (
                <li key={s} className="flex justify-between gap-2">
                  <span>{SLOT_LABEL[s]}</span>
                  <span className="text-xs text-muted">{c.step === s && !c.rejected ? "نوبت فعلی" : fresh ? "تأیید معتبر" : stale ? "نیاز به تأیید دوباره" : "مانده"}</span>
                </li>
              );
            })}
            <li className="flex justify-between"><span>باسکول و خروج</span><span className="text-xs text-muted">{c.step === "done" ? "خروج شد" : c.step === "scale" ? "آماده" : "بعد از تأییدها"}</span></li>
            <li className="flex justify-between"><span>بایگانی فروش</span><span className="text-xs text-muted">{c.step === "scale" || c.step === "done" ? "همان پرونده" : "بعد از تأیید مدیرعامل"}</span></li>
          </ol>
          {c.policyNote && <p className="mt-2 text-xs text-muted">{c.policyNote}</p>}
          {c.rejectReason && <p className="mt-2 text-bad">رد: {c.rejectReason}</p>}
          {act && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="rounded-lg bg-ok px-3 py-2 text-xs text-card" onClick={() => setKind("stamp")}>تأیید</button>
              <button type="button" className="rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad" onClick={props.onReject}>رد</button>
              <button type="button" className="rounded-lg bg-paper px-3 py-2 text-xs" onClick={props.onStop}>توقف</button>
            </div>
          )}
          {act && kind && (
            <fieldset className="mt-3 space-y-1 rounded-lg border border-line p-2">
              <legend className="px-1 text-xs text-muted">نوع تأیید</legend>
              <label className="flex items-center gap-2"><input type="radio" checked={kind === "sign"} onChange={() => setKind("sign")} />نوع ۱ — امضای دستی در جای خودش</label>
              <label className="flex items-center gap-2"><input type="radio" checked={kind === "stamp"} onChange={() => setKind("stamp")} />نوع ۲ — مهر تأیید سیستم (پیش‌فرض)</label>
              {kind === "sign" ? (
                <SignaturePad onSave={(url) => approveAs("sign", url)} />
              ) : (
                <button type="button" className="rounded-lg bg-clay px-3 py-2 text-xs text-card" onClick={() => approveAs("stamp")}>ثبت مهر</button>
              )}
            </fieldset>
          )}
        </section>
        {canReturn(props.role) && (
          <form
            className="space-y-2 rounded-2xl border border-line bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reason.trim()) return;
              props.onBack(to, reason.trim());
              setReason("");
            }}
          >
            <div className="text-sm font-semibold">برگشت یا ارجاع</div>
            <select value={to} onChange={(e) => setTo(e.target.value as Slot)} className="w-full rounded-lg border border-line px-2 py-2 text-sm">
              {pathOf(c).map((s) => (
                <option key={s} value={s}>{SLOT_LABEL[s]}</option>
              ))}
            </select>
            <input value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="علت" className="w-full rounded-lg border border-line px-2 py-2 text-sm" />
            <div className="flex gap-2">
              <button className="rounded-lg bg-night px-3 py-2 text-xs text-card" type="submit">برگشت</button>
              <button className="rounded-lg bg-paper px-3 py-2 text-xs" type="button" onClick={() => reason.trim() && props.onRefer(to, reason.trim())}>ارجاع</button>
            </div>
          </form>
        )}
        <section className="rounded-2xl border border-line bg-card p-3 text-xs text-muted">
          {c.history.map((h, i) => (
            <p key={i} className="mb-1">{h.at} — {h.actor}: {h.action} {h.note}</p>
          ))}
          {c.exit && (
            <p className="mt-2 text-ink">
              خروج: خالص {(c.exit.gross - c.exit.tare).toLocaleString("fa-IR")} کیلو
              {c.exit.operator ? ` — ${c.exit.operator}` : ""}
              {c.exit.source === "device" ? " · از دستگاه باسکول" : c.exit.source === "simulator" ? " · شبیه‌ساز" : " · دستی"}
            </p>
          )}
        </section>
        <section className="rounded-2xl border border-line bg-card p-3">
          {c.messages.map((m) => (
            <p key={m.id} className="mb-1 text-sm">{m.who}: {m.text}</p>
          ))}
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              props.onMessage(text.trim());
              setText("");
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} className="flex-1 rounded-lg border border-line px-2 py-2 text-sm" placeholder="پیام پرونده" />
            <button className="rounded-lg bg-clay px-3 text-sm text-card" type="submit">ارسال</button>
          </form>
          <input
            type="file"
            accept={FILE_ACCEPT}
            className="mt-2 text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const problem = fileProblem(f.type, f.size);
              if (problem) return window.alert(problem);
              const reader = new FileReader();
              reader.onload = () => props.onAttach({ name: f.name, dataUrl: String(reader.result) });
              reader.readAsDataURL(f);
            }}
          />
        </section>
      </aside>
      {full && (
        <button type="button" className="fixed inset-0 z-40 grid place-items-center bg-black/80 p-4" onClick={() => setFull(false)}>
          <img src={page} alt="" className="max-h-full max-w-full" />
        </button>
      )}
    </div>
  );
}

/** امضای خالی ثبت نشود */
function hasInk(c: HTMLCanvasElement) {
  return c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
}

/** فقط محدوده‌ی خط‌های امضا، تا در کادر خودش بزرگ دیده شود */
function croppedInk(c: HTMLCanvasElement) {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let left = c.width, top = c.height, right = 0, bottom = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (!d[i]) continue;
    const x = ((i - 3) / 4) % c.width, y = Math.floor((i - 3) / 4 / c.width);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const out = document.createElement("canvas");
  out.width = right - left + 9;
  out.height = bottom - top + 9;
  out.getContext("2d")!.drawImage(c, left - 4, top - 4, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

function SignaturePad({ onSave }: { onSave: (url: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  function pos(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = ref.current!;
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
  }
  return (
    <div className="mt-3">
      <p className="mb-1 text-xs text-muted">امضای دستی — فقط برای {`همین کاربر`}</p>
      <canvas
        ref={ref}
        width={520}
        height={260}
        className="w-full touch-none rounded-lg border border-line bg-white"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = ref.current!.getContext("2d")!;
          const p = pos(e);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineWidth = 7;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "#10246b";
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const p = pos(e);
          const ctx = ref.current!.getContext("2d")!;
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
      />
      <div className="mt-2 flex gap-2">
        <button type="button" className="rounded bg-paper px-2 py-1 text-xs" onClick={() => {
          const canvas = ref.current!;
          canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
        }}>پاک کردن</button>
        <button type="button" className="rounded bg-clay px-2 py-1 text-xs text-card" onClick={() => hasInk(ref.current!) && onSave(croppedInk(ref.current!))}>ثبت امضا</button>
      </div>
    </div>
  );
}

function ScaleBoard({
  rows,
  can,
  onSave,
}: {
  rows: CaseFile[];
  can: boolean;
  onSave: (id: string, exit: NonNullable<CaseFile["exit"]>) => void;
}) {
  const ready = rows.filter((r) => r.step === "scale");
  const [id, setId] = useState(ready[0]?.id ?? "");
  const [driver, setDriver] = useState("");
  const [plate, setPlate] = useState("");
  const [tare, setTare] = useState("");
  const [gross, setGross] = useState("");
  const [note, setNote] = useState("");
  const [enteredAt, setEnteredAt] = useState("");
  const scale = useWeighbridge();

  useEffect(() => {
    if (!id && ready[0]?.id) setId(ready[0].id);
  }, [ready, id]);

  function capture(kind: "tare" | "gross") {
    const w = scale.status.weight;
    if (w == null || !(w > 0)) return window.alert("وزن معتبری از باسکول خوانده نشده است.");
    if (kind === "tare") {
      setTare(String(w));
      setEnteredAt(nowStamp());
    } else {
      setGross(String(w));
    }
  }

  function sourceOf(): NonNullable<CaseFile["exit"]>["source"] {
    if (scale.status.mode === "serial") return "device";
    if (scale.status.mode === "simulator") return "simulator";
    return "manual";
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {can && (
        <>
          <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">اتصال باسکول</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs ${scale.status.connected ? "bg-emerald-100 text-emerald-800" : "bg-paper text-muted"}`}>
                {scale.status.connected ? (scale.status.stable ? "متصل · پایدار" : "متصل · در حال خواندن") : "قطع"}
              </span>
            </div>
            <p className="text-xs text-muted">
              باسکول USB/سریال از طریق Web Serial (Chrome یا Edge دسکتاپ) یا حالت شبیه‌ساز برای تست بدون سخت‌افزار.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-muted">Baud</label>
              <select
                className="rounded-lg border border-line px-2 py-1 text-sm"
                value={scale.settings.baudRate}
                disabled={scale.status.connected}
                onChange={(e) => scale.setBaudRate(Number(e.target.value))}
              >
                {scale.baudOptions.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              {!scale.status.connected ? (
                <>
                  <button type="button" className="rounded-lg bg-clay px-3 py-1.5 text-sm text-card" onClick={() => void scale.connectSerial()} disabled={!scale.serialSupported}>
                    اتصال دستگاه
                  </button>
                  <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => void scale.startSimulator()}>
                    شبیه‌ساز
                  </button>
                </>
              ) : (
                <button type="button" className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => void scale.disconnect()}>
                  قطع اتصال
                </button>
              )}
            </div>
            {!scale.serialSupported && (
              <p className="text-xs text-amber-700">Web Serial در این محیط پشتیبانی نمی‌شود؛ از شبیه‌ساز یا ورود دستی استفاده کنید.</p>
            )}
            {scale.status.error && <p className="text-xs text-red-600">{scale.status.error}</p>}
            {scale.status.connected && (
              <div className="rounded-xl bg-night px-4 py-3 text-card">
                <div className="text-xs text-line">{scale.status.portLabel}</div>
                <div className="mt-1 font-mono text-3xl tracking-tight">
                  {scale.status.weight != null ? scale.status.weight.toLocaleString("fa-IR") : "—"}
                  <span className="mr-2 text-base text-line">کیلوگرم</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="rounded-lg bg-clay px-3 py-1.5 text-sm" onClick={() => capture("tare")}>ثبت به‌عنوان وزن خالی</button>
                  <button type="button" className="rounded-lg bg-white/15 px-3 py-1.5 text-sm" onClick={() => capture("gross")}>ثبت به‌عنوان وزن پر</button>
                </div>
              </div>
            )}
          </div>

          <form
            className="space-y-2 rounded-2xl border border-line bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const t = Number(tare), g = Number(gross);
              if (!id || !driver.trim() || !plate.trim() || !(t > 0) || !(g > t)) {
                return window.alert("راننده، خودرو و وزن‌ها را درست وارد کنید (وزن پر باید از وزن خالی بیشتر باشد).");
              }
              const now = nowStamp();
              onSave(id, {
                driver: driver.trim(),
                plate: plate.trim(),
                enteredAt: enteredAt || now,
                leftAt: now,
                tare: t,
                gross: g,
                note,
                operator: "",
                source: sourceOf(),
              });
              setDriver(""); setPlate(""); setTare(""); setGross(""); setNote(""); setEnteredAt("");
            }}
          >
            <h2 className="font-semibold">ثبت خروج</h2>
            <p className="text-xs text-muted">وزن را از باسکول بخوانید یا دستی وارد کنید. اگر تأییدها کامل نباشد، خروج ثبت نمی‌شود.</p>
            <select value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-lg border border-line px-2 py-2 text-sm">
              {ready.length === 0 && <option value="">پرونده آماده‌ای نیست</option>}
              {ready.map((r) => (
                <option key={r.id} value={r.id}>{r.id}</option>
              ))}
            </select>
            <input value={driver} onChange={(e) => setDriver(e.target.value)} className="w-full rounded-lg border border-line px-2 py-2 text-sm" placeholder="راننده" />
            <input value={plate} onChange={(e) => setPlate(e.target.value)} className="w-full rounded-lg border border-line px-2 py-2 text-sm" placeholder="پلاک خودرو" />
            <input type="number" inputMode="decimal" value={tare} onChange={(e) => setTare(e.target.value)} className="w-full rounded-lg border border-line px-2 py-2 text-sm" placeholder="وزن خالی خودرو (کیلوگرم)" />
            <input type="number" inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} className="w-full rounded-lg border border-line px-2 py-2 text-sm" placeholder="وزن پر خودرو (کیلوگرم)" />
            <p className="text-sm">خالص: {Math.max(0, Number(gross) - Number(tare) || 0).toLocaleString("fa-IR")} کیلوگرم</p>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مغایرت یا توضیح" className="w-full rounded-lg border border-line px-2 py-2 text-sm" />
            <button className="w-full rounded-lg bg-clay py-2 text-card" type="submit" disabled={!ready.length}>تأیید خروج</button>
          </form>
        </>
      )}
      <div className={`rounded-2xl border border-line bg-card p-4 text-sm ${can ? "lg:col-span-2" : ""}`}>
        <h3 className="mb-2 font-semibold">پرونده‌های باسکول</h3>
        {rows.length === 0 && <p className="text-muted">موردی نیست.</p>}
        {rows.map((r) => (
          <p key={r.id} className="border-b border-line py-2">
            {r.id} — {caseStatus(r)}
            {r.exit ? ` · خالص ${(r.exit.gross - r.exit.tare).toLocaleString("fa-IR")} کیلو` : ""}
            {r.exit?.source === "device" ? " · از دستگاه" : r.exit?.source === "simulator" ? " · شبیه‌ساز" : r.exit ? " · دستی" : ""}
          </p>
        ))}
      </div>
    </div>
  );
}

function Reports({ cases }: { cases: CaseFile[] }) {
  const [kind, setKind] = useState("همه");
  const rows = cases.filter((c) => {
    if (kind === "همه") return true;
    if (kind === "صادراتی") return c.route === "export";
    if (kind === "عادی") return c.route === "normal";
    return caseStatus(c).includes(kind);
  });
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {["همه", "عادی", "صادراتی", "رد", "برگشت", "خروج"].map((k) => (
          <button key={k} type="button" className={`rounded-full px-3 py-1 text-sm ${kind === k ? "bg-clay text-card" : "bg-card"}`} onClick={() => setKind(k)}>{k}</button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" className="rounded-full bg-clay px-4 py-1 text-sm text-card" onClick={() => exportCasesXlsx(rows)}>خروجی Excel ({rows.length} پرونده)</button>
        <button type="button" className="rounded-full border border-line bg-card px-4 py-1 text-sm" onClick={() => exportCasesCsv(rows)}>خروجی CSV</button>
      </div>
      <List rows={rows} onOpen={() => undefined} />
    </div>
  );
}

function StaffTable({ staff, onToggle }: { staff: AppState["staff"]; onToggle: (id: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card text-sm">
      <table className="w-full">
        <tbody>
          {staff.map((s) => (
            <tr key={s.id} className="border-t border-line">
              <td className="px-3 py-2">{s.name}</td>
              <td className="px-3 py-2">{s.title}</td>
              <td className="px-3 py-2">{s.username}</td>
              <td className="px-3 py-2">{s.active ? "فعال" : "غیرفعال / در انتظار تأیید"}</td>
              <td className="px-3 py-2"><button type="button" className="text-clay" onClick={() => onToggle(s.id)}>تغییر وضعیت</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PolicyEditor({ policy, onChange }: { policy: AppState["policy"]; onChange: (p: AppState["policy"]) => void }) {
  function row(label: string, key: "normal" | "export") {
    const v = policy[key];
    return (
      <div className="rounded-2xl border border-line bg-card p-4">
        <h3 className="mb-2 font-semibold">{label}</h3>
        <label className="mb-2 flex gap-2 text-sm"><input type="checkbox" checked={v.accountant} onChange={(e) => onChange({ ...policy, [key]: { ...v, accountant: e.target.checked } })} /> حسابدار</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={v.finance} onChange={(e) => onChange({ ...policy, [key]: { ...v, finance: e.target.checked } })} /> مدیر مالی</label>
      </div>
    );
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {row("حواله عادی", "normal")}
      {row("حواله صادراتی", "export")}
      <p className="text-xs text-muted md:col-span-2">چهار حالت با روشن و خاموش کردن این دو گزینه ساخته می‌شود. پرونده‌های قبلی مسیر خودشان را نگه می‌دارند.</p>
    </div>
  );
}
