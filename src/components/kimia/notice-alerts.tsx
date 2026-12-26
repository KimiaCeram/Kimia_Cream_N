import { useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import type { AppState } from "@/lib/app/model";
import { showSystem, systemSupported, takeFresh, type AlertPrefs } from "@/lib/app/notice-alerts";

type Notice = AppState["notices"][number];
const MAX = 3;

export function NoticePopups(props: { notices: Notice[]; prefs: AlertPrefs; onOpen: (n: Notice) => void }) {
  // اعلان‌هایی که هنگام ورود از قبل وجود داشتند پاپ‌آپ نمی‌شوند
  const seen = useRef<Set<string> | null>(null);
  seen.current ??= new Set(props.notices.map((n) => n.id));
  const [items, setItems] = useState<Notice[]>([]);

  useEffect(() => {
    const fresh = takeFresh(props.notices, seen.current!);
    if (!fresh.length) return;
    if (props.prefs.popup) setItems((old) => [...fresh, ...old]);
    if (props.prefs.system) fresh.slice(0, MAX).forEach((n) => void showSystem(n));
  }, [props.notices, props.prefs]);

  // فقط مواردی که هنوز خوانده نشده‌اند
  const live = props.prefs.popup ? items.filter((i) => props.notices.some((n) => n.id === i.id && !n.read)) : [];

  useEffect(() => {
    if (!items.length) return;
    const t = window.setTimeout(() => setItems([]), 8000);
    return () => window.clearTimeout(t);
  }, [items]);

  if (!live.length) return null;
  const drop = (id: string) => setItems((old) => old.filter((x) => x.id !== id));

  return (
    <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-3 top-0 z-40 mx-auto flex max-w-md flex-col gap-2" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}>
      {live.slice(0, MAX).map((n) => (
        <div key={n.id} className="pop-in pointer-events-auto flex items-start gap-2 rounded-xl border border-line bg-card p-3 shadow-xl">
          <Bell size={18} className="mt-1 shrink-0 text-clay" />
          <button type="button" className="min-w-0 flex-1 text-right" onClick={() => { drop(n.id); props.onOpen(n); }}>
            <div className="text-sm font-medium">{n.text}</div>
            <div className="text-xs text-muted">{n.caseId ? `${n.caseId} · ` : ""}{n.at}</div>
          </button>
          <button type="button" aria-label="بستن" className="shrink-0 p-1 text-muted" onClick={() => drop(n.id)}><X size={16} /></button>
        </div>
      ))}
      {live.length > MAX && <div className="self-center rounded-full bg-night px-3 py-1 text-xs text-white">و {(live.length - MAX).toLocaleString("fa-IR")} اعلان دیگر</div>}
    </div>
  );
}

export function AlertSettings({ prefs, onChange }: { prefs: AlertPrefs; onChange: (p: AlertPrefs) => void }) {
  const [problem, setProblem] = useState("");

  async function setSystem(on: boolean) {
    setProblem("");
    if (on && (await Notification.requestPermission()) !== "granted") {
      setProblem("اجازه‌ی اعلان داده نشده است. آن را از تنظیمات مرورگر یا دستگاه فعال کنید.");
      return;
    }
    onChange({ ...prefs, system: on });
  }

  return (
    <div className="mb-3 space-y-2 rounded-2xl border border-line bg-card p-4 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={prefs.popup} onChange={(e) => onChange({ ...prefs, popup: e.target.checked })} />
        نمایش پاپ‌آپ بالای صفحه برای اعلان‌های جدید
      </label>
      {systemSupported() && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={prefs.system && Notification.permission === "granted"} onChange={(e) => void setSystem(e.target.checked)} />
          اعلان سیستمی وقتی برنامه باز است ولی در پس‌زمینه است
        </label>
      )}
      {problem && <p role="alert" className="text-bad">{problem}</p>}
      <p className="text-xs text-muted">این تنظیم فقط برای همین دستگاه ذخیره می‌شود.</p>
    </div>
  );
}
