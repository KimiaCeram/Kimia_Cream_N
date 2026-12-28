import { useEffect, useRef, useState, type PointerEvent } from "react";
import { FILE_ACCEPT, fileProblem } from "@/lib/app/files";
import { exportInvoice } from "@/lib/app/export-invoice";
import type { MouseEvent } from "react";
import { Chat } from "@/components/kimia/chat";
import { reportSaveError, saveFile } from "@/lib/save-file";
import { download, useDocPages } from "@/lib/app/use-doc-pages";
import { detectPaper, FULL_PAGE, slotPos, toQuad, type Pos, type Pt, type Quad } from "@/lib/app/placement";
import { Archive, BarChart3, Bell, FilePlus2, FileText, KeyRound, LayoutDashboard, LogOut, Menu, Scale, Search, Settings, Stamp, Upload, UserRound, Users, X } from "lucide-react";
import logoMark from "@/assets/logo-mark.png";
import { AuthScreen } from "@/components/kimia/login";
import { Dashboard } from "@/components/kimia/dashboard";
import { CasesTable } from "@/components/kimia/cases";
import { ChangePassword, Profile, StaffManager } from "@/components/kimia/account";
import { ConfirmDialog, StatusBadge, type Ask } from "@/components/kimia/ui";
import {
  approvalsComplete,
  canActOnStep,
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
import { validateSignup } from "@/lib/app/accounts";
import { useWeighbridge } from "@/lib/weighbridge/use-weighbridge";
import { badgeText, loadPrefs, ownNotices, savePrefs } from "@/lib/app/notice-alerts";
import { AlertSettings, NoticePopups } from "@/components/kimia/notice-alerts";
import { ForcePasswordScreen, TempPasswordDialog } from "@/components/kimia/password-reset";

type Page = "chat" | "dash" | "inbox" | "new" | "cases" | "havaleh" | "file" | "scale" | "archive" | "notices" | "reports" | "staff" | "settings" | "profile" | "password";

const ALL: Role[] = ["admin", "ceo", "salesManager", "finance", "accountant", "sales", "archive", "weighbridge"];

const NAV: { id: Page; label: string; group: string; roles: Role[] }[] = [
  { id: "dash", group: "داشبورد", label: "داشبورد", roles: ALL },
  { id: "cases", group: "فرآیندهای فروش", label: "پرونده‌های فروش", roles: ALL },
  { id: "new", group: "فرآیندهای فروش", label: "ثبت پرونده جدید", roles: ["admin", "sales", "salesManager"] },
  { id: "havaleh", group: "فرآیندهای فروش", label: "حواله‌ها", roles: ALL },
  { id: "inbox", group: "فرآیندهای فروش", label: "تأییدها و امضاها", roles: ALL },
  { id: "scale", group: "عملیات", label: "باسکول و خروج کالا", roles: ["admin", "weighbridge", "ceo"] },
  { id: "reports", group: "مدیریت و نظارت", label: "گزارش‌ها و آمار", roles: ["admin", "ceo", "salesManager", "finance"] },
  { id: "archive", group: "مدیریت و نظارت", label: "بایگانی اسناد", roles: ["admin", "archive", "salesManager", "ceo"] },
  { id: "staff", group: "مدیریت و نظارت", label: "مدیریت کاربران", roles: ["admin"] },
  { id: "settings", group: "مدیریت و نظارت", label: "تنظیمات سیستم", roles: ["admin", "salesManager"] },
  { id: "chat", group: "حساب کاربری", label: "گفتگو", roles: ALL },
  { id: "notices", group: "حساب کاربری", label: "اعلان‌ها", roles: ALL },
  { id: "profile", group: "حساب کاربری", label: "پروفایل من", roles: ALL },
  { id: "password", group: "حساب کاربری", label: "تغییر رمز عبور", roles: ALL },
];

/** همان نقش‌هایی که سرور اجازه‌ی توقف می‌دهد */
const STOP_ROLES: Role[] = ["admin", "ceo", "salesManager", "finance"];

function isActionable(c: CaseFile) {
  return !(c.rejected || c.stopped || c.step === "done" || c.step === "scale");
}

function canAct(role: Role, c: CaseFile) {
  return isActionable(c) && canActOnStep(role, c.step);
}

/** برگشت و ارجاع: فقط مسئول مرحله‌ی جاری */
function canReturn(role: Role, c: CaseFile) {
  return canAct(role, c) && (role === "ceo" || role === "salesManager" || role === "finance" || role === "accountant");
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
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [reg, setReg] = useState({ name: "", username: "", password: "", confirm: "", role: "sales" as Role });
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [authError, setAuthError] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [alertPrefs, setAlertPrefs] = useState(loadPrefs);
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);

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
    const id = "n" + Date.now();
    ownNotices.add(id);
    return { ...d, notices: [{ id, text, at: nowStamp(), caseId, read: false }, ...d.notices] };
  }
  async function login(username: string, password: string) {
    setBusy(true);
    setAuthError("");
    const r = await cloud.login(username, password, remember);
    setBusy(false);
    if (r.error) setAuthError(r.error);
    else setPass("");
  }
  async function signup() {
    const err = validateSignup(reg);
    setAuthError(err ?? "");
    if (err) return;
    setBusy(true);
    const r = await cloud.signup(reg);
    setBusy(false);
    if (r.error) return setAuthError(r.error);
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
    return (
      <div className="grid min-h-screen place-items-center bg-paper" role="status" aria-label="در حال بارگذاری">
        <div className="w-full max-w-sm space-y-3 px-6">
          <img src={logoMark} alt="" className="mx-auto h-16" />
          {[1, 2, 3].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-line" />)}
        </div>
      </div>
    );
  }

  if (cloud.mustChange) {
    return <ForcePasswordScreen onSave={cloud.setNewPassword} onCancel={() => void cloud.logout()} />;
  }

  if (!me) {
    return (
      <>
        <AuthScreen
          mode={mode}
          setMode={(m) => { setMode(m); setAuthError(""); }}
          user={user}
          setUser={setUser}
          pass={pass}
          setPass={setPass}
          remember={remember}
          setRemember={setRemember}
          reg={reg}
          setReg={setReg}
          busy={busy}
          error={authError}
          onSubmit={() => void (mode === "login" ? login(user.trim(), pass) : signup())}
        />
        {toast && <div role="status" className="pop-in fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-xl bg-night px-4 py-3 text-center text-sm text-white shadow-lg">{toast}</div>}
      </>
    );
  }

  const who = me;
  const nav = NAV.filter((n) => n.roles.includes(who.role));
  const open = data.cases.find((c) => c.id === openId) ?? null;
  const visible = data.cases.filter((c) => `${c.id} ${c.note} ${c.originalName} ${c.createdBy}`.includes(q.trim()));
  const inbox = data.cases.filter((c) => canAct(who.role, c) || (who.role === "weighbridge" && c.step === "scale" && !c.rejected && !c.stopped) || (who.role === "sales" && (c.rejected || c.returned)));
  const openCase = (id: string) => go("file", id);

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
        step: pathOf(c)[0]!,
        returned: true,
        rejected: false,
        marks: c.marks.map((m) => ({ ...m, stale: true })),
        history: [...c.history, { at: nowStamp(), actor: who.name, action: "نسخه جدید فایل", note: `${name} — نسخه قبلی حفظ شد؛ تأییدهای قبلی باطل شد` }],
      }),
      "نسخه جدید فایل بارگذاری شد.",
    );
  }

  async function reject(id: string, reason: string) {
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
    const c = data.cases.find((x) => x.id === id);
    if (!c || !canReturn(who.role, c)) return ping("مجوز برگشت ندارید");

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
    const c = data.cases.find((x) => x.id === id);
    if (!c || !canReturn(who.role, c)) return ping("مجوز ارجاع ندارید");
    const path = pathOf(c);
    if (path.indexOf(to) >= path.indexOf(c.step as Slot)) return ping("ارجاع فقط به مرحله قبلی ممکن است");
    // ثبت ارجاع از مسیر saveCase انجام و در سرور کنترل می‌شود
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

  async function stop(id: string, reason: string) {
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

  const unreadCount = data.notices.filter((n) => !n.read).length;

  function openNotice(n: AppState["notices"][number]) {
    patch((d) => ({ ...d, notices: d.notices.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }));
    go(n.caseId ? "file" : "notices", n.caseId || undefined);
  }

  const found = q.trim() ? visible.slice(0, 6) : [];

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="flex min-h-screen">
        <aside className={`no-print fixed inset-y-0 right-0 z-20 flex w-64 flex-col overflow-y-auto bg-night text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 ${menu ? "translate-x-0" : "invisible translate-x-full md:visible"}`}>
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white p-1"><img src={logoMark} alt="" className="h-full w-full object-contain" /></span>
              <div>
                <div className="font-bold">کیمیا سرام</div>
                <div className="text-xs text-white/60">پنل هوشمند</div>
              </div>
            </div>
            <button className="p-1 md:hidden" type="button" onClick={() => setMenu(false)} aria-label="بستن منو"><X size={18} /></button>
          </div>
          <nav className="flex-1 p-3">
            {[...new Set(nav.map((n) => n.group))].map((group) => (
              <div key={group} className="mb-3">
                {group !== "داشبورد" && <p className="px-3 pb-1 text-xs text-white/45">{group}</p>}
                {nav.filter((n) => n.group === group).map((item) => (
                  <button key={item.id} type="button" onClick={() => go(item.id)} aria-current={page === item.id ? "page" : undefined} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${page === item.id ? "!bg-clay font-semibold" : ""}`}>
                    <Icon id={item.id} />
                    {item.label}
                  </button>
                ))}
                {group === "حساب کاربری" && (
                  <button type="button" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm" onClick={() => void cloud.logout()}>
                    <LogOut size={16} /> خروج از سیستم
                  </button>
                )}
              </div>
            ))}
          </nav>
          <div className="border-t border-white/10 p-4 text-sm">
            <div>{who.name}</div>
            <div className="text-xs text-white/60">{who.title}</div>
          </div>
        </aside>
        {menu && <button className="fade-in fixed inset-0 z-[15] bg-black/40 md:hidden" aria-label="بستن منو" onClick={() => setMenu(false)} />}
        <div className="min-w-0 flex-1">
          <header className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-card px-4 py-3">
            <button type="button" className="-m-2 p-2 md:hidden" onClick={() => setMenu(true)} aria-label="منو"><Menu /></button>
            <h1 className="hidden font-semibold whitespace-nowrap sm:block">{page === "file" ? "پرونده حواله" : nav.find((n) => n.id === page)?.label}</h1>
            <div className="relative mr-auto w-full max-w-sm">
              <Search className="pointer-events-none absolute top-3 right-2.5 text-muted" size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} placeholder="جست‌وجوی پرونده…" aria-label="جست‌وجوی سراسری" className="field !bg-paper !pr-9" />
              {q.trim() && (
                <div className="pop-in absolute inset-x-0 top-full mt-1 overflow-hidden rounded-xl border border-line bg-card shadow-xl">
                  {!found.length && <p className="p-3 text-sm text-muted">چیزی پیدا نشد.</p>}
                  {found.map((c) => (
                    <button key={c.id} type="button" className="flex w-full items-center justify-between gap-2 border-t border-line px-3 py-2 text-sm first:border-0" onClick={() => { setQ(""); openCase(c.id); }}>
                      <span dir="ltr">{c.id}</span>
                      <StatusBadge c={c} />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" onClick={() => go("notices")} aria-label={unreadCount ? `اعلان‌ها، ${badgeText(unreadCount)} خوانده‌نشده` : "اعلان‌ها"} className="relative p-1.5">
              <Bell size={19} />
              {unreadCount > 0 && <span aria-hidden className="absolute -top-1 -left-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand-red px-1 text-[11px] leading-none font-bold text-white">{badgeText(unreadCount)}</span>}
            </button>
          </header>
          <main key={page} className="page-in mx-auto max-w-7xl p-4 md:p-6">
            {page === "dash" && (
              <Dashboard
                cases={data.cases}
                attention={inbox}
                notices={data.notices}
                name={who.name}
                quick={nav.filter((n) => ["new", "inbox", "cases", "scale", "reports", "staff"].includes(n.id)).map((n) => ({ label: n.label, icon: <Icon id={n.id} />, run: () => go(n.id) }))}
                onOpen={openCase}
                onList={(p) => go(nav.some((n) => n.id === p) ? p : "cases")}
                onNotices={() => go("notices")}
              />
            )}
            {page === "inbox" && <CasesTable key="inbox" rows={inbox} onOpen={openCase} />}
            {page === "havaleh" && <CasesTable key="havaleh" rows={data.cases} onOpen={openCase} documents />}
            {page === "profile" && <Profile me={who} />}
            {page === "password" && <ChangePassword onSave={cloud.changePassword} />}
            {page === "new" && (
              <NewCase
                policy={data.policy}
                canOverride={who.role === "admin" || who.role === "salesManager"}
                onCreate={(item) => {
                  const row: CaseFile = {
                    ...item,
                    // بزرگ‌ترین شماره‌ی موجود + ۱؛ شمردن پرونده‌ها می‌توانست شماره‌ی تکراری بسازد
                    id: "PR-1404-" + String(1 + Math.max(599, ...data.cases.map((x) => Number(/^PR-1404-(\d+)$/.exec(x.id)?.[1] ?? 0)))),
                    createdAt: nowStamp(),
                    createdBy: who.name,
                    step: pathOf(item)[0]!,
                    rejected: false,
                    rejectReason: "",
                    returned: false,
                    stopped: false,
                    history: [{ at: nowStamp(), actor: who.name, action: "بارگذاری تصویر حواله", note: item.originalName }],
                    marks: [],
                    attachments: [],
                    messages: [],
                    exit: null,
                  };
                  patch((d) => notify("پرونده " + row.id + " ساخته شد.", row.id, { ...d, cases: [row, ...d.cases] }));
                  ping("پرونده ساخته شد. مشخصات روی تصویر می‌ماند و دوباره پرسیده نشد.");
                  go("file", row.id);
                }}
              />
            )}
            {page === "chat" && <Chat me={who.id} staff={data.staff} />}
            {page === "cases" && <CasesTable key="cases" rows={data.cases} onOpen={openCase} />}
            {page === "file" && open && (
              <CaseView
                c={open}
                role={who.role}
                actor={who.name}
                title={who.title}
                key={open.id}
                onApprove={(method, url, pos) => approve(open.id, method, url, pos)}
                staff={data.staff}
                onReject={() => setAsk({ title: "رد پرونده " + open.id, confirm: "رد پرونده", danger: true, reasonLabel: "علت رد", run: (reason) => void reject(open.id, reason) })}
                onBack={(to, reason) => sendBack(open.id, to, reason)}
                onRefer={(to, reason) => refer(open.id, to, reason)}
                onStop={() => setAsk({ title: "توقف پرونده " + open.id, confirm: "توقف پرونده", danger: true, reasonLabel: "علت توقف", run: (reason) => void stop(open.id, reason) })}
                onMessage={(text) =>
                  updateCase(open.id, (c) => ({ ...c, messages: [...c.messages, { id: "m" + Date.now(), who: who.name, at: nowStamp(), text }] }), "پیام جدید در پرونده")
                }
                onNewVersion={(name, url) => newVersion(open.id, name, url)}
                onAttach={(file) => updateCase(open.id, (c) => ({ ...c, attachments: [...c.attachments, file] }), "پیوست اضافه شد")}
              />
            )}
            {page === "scale" && (
              <ScaleBoard
                rows={data.cases.filter((c) => c.step === "scale" || c.step === "done")}
                can={who.role === "admin" || who.role === "weighbridge"}
                onSave={(id, exit) => {
                  const c = data.cases.find((x) => x.id === id);
                  if (!c || c.step !== "scale" || c.rejected || c.stopped || c.returned || !approvalsComplete(c)) {
                    return ping("خروج مجاز نیست؛ تأییدهای الزامی کامل نیست.");
                  }
                  updateCase(
                    id,
                    (row) => ({
                      ...row,
                      step: "done",
                      exit: { ...exit, operator: who.name },
                      history: [...row.history, { at: nowStamp(), actor: who.name, action: "تأیید خروج", note: String(exit.gross - exit.tare) }],
                    }),
                    "خروج تکمیل شد و در بایگانی ماند.",
                  );
                  ping("خروج ثبت شد");
                }}
              />
            )}
            {page === "archive" && (
              <CasesTable key="archive" rows={data.cases.filter((c) => c.step === "scale" || c.step === "done")} onOpen={openCase} documents />
            )}
            {page === "notices" && (
              <>
              <AlertSettings prefs={alertPrefs} onChange={(p) => { savePrefs(p); setAlertPrefs(p); }} />
              <section className="rounded-2xl border border-line bg-card">
                {data.notices.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className="block w-full border-b border-line px-4 py-3 text-right"
                    onClick={() => openNotice(n)}
                  >
                    <div className={n.read ? "text-muted" : "font-medium"}>{n.text}</div>
                    <div className="text-xs text-muted">{n.at}</div>
                  </button>
                ))}
              </section>
              </>
            )}
            {page === "reports" && <Reports cases={visible} onOpen={openCase} />}
            {page === "staff" && (
              <StaffManager
                staff={data.staff}
                cases={data.cases}
                meId={who.id}
                nav={NAV}
                ask={setAsk}
                onReset={who.role === "admin" ? async (id) => {
                  const r = await cloud.adminResetPassword(id);
                  if (!r.password) return ping(r.error ?? "بازنشانی رمز انجام نشد.", 4000);
                  setTemp({ name: data.staff.find((s) => s.id === id)?.name ?? "", password: r.password });
                } : undefined}
                onToggle={(id) => patch((d) => ({ ...d, staff: d.staff.map((s) => (s.id === id ? { ...s, active: !s.active } : s)) }))}
              />
            )}
            {page === "settings" && (
              <PolicyEditor
                policy={data.policy}
                onChange={(policy) => {
                  patch((d) => ({ ...d, policy }));
                  ping("سیاست پیش‌فرض ذخیره شد. پرونده‌های قبلی عوض نشدند.");
                }}
              />
            )}
          </main>
        </div>
      </div>
      <NoticePopups key={who.id} notices={data.notices} prefs={alertPrefs} onOpen={openNotice} />
      {cloud.syncError && <div className="no-print fixed top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-bad px-4 py-1.5 text-xs text-card">ارسال به سرور ناموفق بود؛ دوباره تلاش می‌شود.</div>}
      {toast && <div role="status" className="pop-in fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-xl bg-night px-4 py-3 text-center text-sm text-white shadow-lg">{toast}</div>}
      {temp && <TempPasswordDialog name={temp.name} password={temp.password} onClose={() => setTemp(null)} />}
      {ask && <ConfirmDialog key={ask.title} ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}

function Icon({ id }: { id: Page }) {
  const Glyph = {
    chat: Bell, dash: LayoutDashboard, inbox: Stamp, new: FilePlus2, cases: FileText, havaleh: Upload, file: FileText, scale: Scale,
    archive: Archive, notices: Bell, reports: BarChart3, staff: Users, settings: Settings, profile: UserRound, password: KeyRound,
  }[id];
  return <Glyph size={16} />;
}

function NewCase({
  policy,
  canOverride,
  onCreate,
}: {
  policy: AppState["policy"];
  canOverride: boolean;
  onCreate: (c: Pick<CaseFile, "slots" | "route" | "needAccountant" | "needFinance" | "policyNote" | "note" | "originalName" | "originalUrl">) => void;
}) {
  const [route, setRoute] = useState<"normal" | "export">("normal");
  const defaults = route === "export" ? policy.export : policy.normal;
  const [note, setNote] = useState("");
  const [policyNote, setPolicyNote] = useState("");
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const fromPolicy = () => pathOf({ needAccountant: defaults.accountant, needFinance: defaults.finance });
  const [slots, setSlots] = useState<Slot[]>(fromPolicy);
  useEffect(() => {
    setSlots(fromPolicy());
  }, [defaults.accountant, defaults.finance]);
  return (
    <form
      className="max-w-xl space-y-3 rounded-2xl border border-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        if (!slots.length) return window.alert("دست‌کم یک سمت را برای تأیید انتخاب کنید.");
        onCreate({
          route,
          slots,
          needAccountant: slots.includes("accountant"),
          needFinance: slots.includes("finance"),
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
      <fieldset className="space-y-1 text-sm">
        <legend className="font-semibold">تأیید چه سمت‌هایی لازم است؟</legend>
        {(Object.keys(SLOT_LABEL) as Slot[]).map((k) => (
          <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={slots.includes(k)} onChange={(e) => setSlots(e.target.checked ? [...slots, k] : slots.filter((x) => x !== k))} /> {SLOT_LABEL[k]}</label>
        ))}
      </fieldset>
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
  staff: AppState["staff"];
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
  // توقف مثل قبل: مدیر سیستم روی هر پرونده‌ی باز، بقیه فقط در نوبت خودشان
  const canStop = STOP_ROLES.includes(props.role) && (act || (props.role === "admin" && isActionable(c)));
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
  const slots = pathOf(c);
  const approved = slots.filter((s) => c.marks.some((m) => m.slot === s && !m.stale));
  const remaining = slots.filter((s) => !approved.includes(s));
  const closed = c.rejected || c.stopped;
  const stageRole: Role | null = closed || c.step === "done" ? null : c.step === "scale" ? "weighbridge" : SLOT_ROLE[c.step];
  const owners = props.staff.filter((s) => s.active && s.role === stageRole).map((s) => s.name);
  const rejectedBy = c.rejected ? [...c.history].reverse().find((h) => h.action === "رد") : undefined;
  const last = c.history.at(-1);
  const names = (list: Slot[]) => list.map((s) => SLOT_LABEL[s]).join("، ") || "—";
  const summary: [string, string][] = [
    ["مرحله فعلی", c.step === "done" ? "تکمیل‌شده" : c.step === "scale" ? "باسکول و خروج" : SLOT_LABEL[c.step]],
    ["مسئول فعلی", stageRole ? owners.join("، ") || "کاربر فعالی برای این نقش نیست" : "—"],
    ["تأییدهای انجام‌شده", names(approved)],
    ["تأییدهای باقی‌مانده", names(remaining)],
    ["آخرین تغییر", last ? `${last.at} — ${last.actor}` : c.createdAt],
    ...(c.rejected ? ([["رد توسط", rejectedBy?.actor ?? "—"], ["علت رد", c.rejectReason]] as [string, string][]) : []),
  ];
  const heading = (t: string) => <h3 className="mb-2 text-sm font-semibold text-night">{t}</h3>;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-2xl border border-line bg-card p-4 lg:col-span-2">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold" dir="ltr">{c.id}</h2>
          <StatusBadge c={c} />
        </div>
        {c.returned && (() => {
          const h = [...c.history].reverse().find((x) => x.action === "برگشت برای اصلاح" || x.action === "ارجاع");
          return h?.note ? <p role="note" className="mb-3 whitespace-pre-wrap rounded-lg border border-clay p-3 text-sm"><b>یادداشت برگشت از {h.actor}:</b>{"\n"}{h.note}</p> : null;
        })()}
        <dl className="grid gap-x-6 gap-y-3 text-sm max-sm:grid-cols-2 max-sm:gap-x-3 sm:grid-cols-2 xl:grid-cols-3">
          {summary.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
      </section>
      <section className="rounded-2xl border border-line bg-card p-4 lg:col-span-2">
        {heading("اطلاعات مشتری و اقلام کالا")}
        <p className="text-sm text-muted">مشخصات مشتری و کالا روی تصویر حواله (بخش «حواله و اسناد») است و جداگانه در سامانه ثبت نمی‌شود.</p>
        <p className="mt-2 text-sm">ثبت‌کننده: {c.createdBy} · {c.createdAt} · {c.route === "export" ? "صادراتی" : "عادی"}{c.note ? ` · ${c.note}` : ""}</p>
      </section>
      <section className="min-w-0 rounded-2xl border border-line bg-card p-3">
        {heading("حواله و اسناد")}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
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
          {heading("مهر و امضاها")}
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
          {(act || canStop) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {act && <button type="button" className="rounded-lg bg-ok px-3 py-2 text-xs text-card" onClick={() => setKind("stamp")}>تأیید</button>}
              {act && <button type="button" className="rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad" onClick={props.onReject}>رد</button>}
              {canStop && <button type="button" className="rounded-lg bg-paper px-3 py-2 text-xs" onClick={props.onStop}>توقف</button>}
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
        {canReturn(props.role, c) && (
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
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} required rows={4} maxLength={2000} aria-label="دلایل و درخواست‌ها" placeholder="دلایل برگشت و درخواست‌های خود را بنویسید" className="w-full rounded-lg border border-line px-2 py-2 text-sm" />
            <div className="flex gap-2">
              <button className="rounded-lg bg-night px-3 py-2 text-xs text-card" type="submit">برگشت</button>
              <button className="rounded-lg bg-paper px-3 py-2 text-xs" type="button" onClick={() => reason.trim() && props.onRefer(to, reason.trim())}>ارجاع</button>
            </div>
          </form>
        )}
        <section className="rounded-2xl border border-line bg-card p-3 text-xs text-muted">
          {heading("تاریخچه گردش کار")}
          {c.history.map((h, i) => (
            <p key={i} className="mb-1">{h.at} — {h.actor}: {h.action} <span className="whitespace-pre-wrap">{h.note}</span></p>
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
          {heading("پیام‌ها و پیوست‌ها")}
          {c.attachments.map((a, i) => (
            <button key={i} type="button" className="mb-1 block max-w-full truncate text-xs text-clay" onClick={() => download(a.dataUrl).then((b) => saveFile(b, a.name)).catch(reportSaveError)}>{a.name}</button>
          ))}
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

function Reports({ cases, onOpen }: { cases: CaseFile[]; onOpen: (id: string) => void }) {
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
      <CasesTable rows={rows} onOpen={onOpen} />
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
