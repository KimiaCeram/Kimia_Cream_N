import { useEffect, useState, type ReactNode } from "react";
import { caseStatus, type CaseFile } from "@/lib/app/model";

/** کلید مرتب‌سازی تاریخ شمسی؛ ارقام فارسی و لاتین را یکسان می‌کند. */
export function dateKey(at: string) {
  const latin = at.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  const [y = "", m = "", d = "", h = "", min = ""] = latin.match(/\d+/g) ?? [];
  return y + [m, d, h, min].map((v) => v.padStart(2, "0")).join("");
}

export const fa = (n: number) => n.toLocaleString("fa-IR");

export function StatusBadge({ c }: { c: CaseFile }) {
  const tone = c.rejected
    ? "bg-bad-soft text-bad"
    : c.stopped || c.returned
      ? "bg-wait-soft text-wait"
      : c.step === "done"
        ? "bg-ok-soft text-ok"
        : c.step === "scale"
          ? "bg-info-soft text-info"
          : "bg-clay-soft text-clay";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{caseStatus(c)}</span>;
}

export function Panel({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export type Ask = {
  title: string;
  text?: string;
  confirm: string;
  danger?: boolean;
  /** اگر مقدار داشته باشد، کاربر باید علت بنویسد. */
  reasonLabel?: string;
  run: (reason: string) => void;
};

/** پنجره‌ی تأیید؛ جایگزین window.prompt */
export function ConfirmDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-night/50 p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={ask.title}
        className="pop-in w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ask.reasonLabel && reason.trim().length < 2) return;
          onClose();
          ask.run(reason.trim());
        }}
      >
        <h2 className="font-bold">{ask.title}</h2>
        {ask.text && <p className="mt-2 text-sm text-muted">{ask.text}</p>}
        {ask.reasonLabel && (
          <label className="mt-3 block text-sm">
            {ask.reasonLabel}
            <textarea autoFocus required minLength={2} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="field mt-1" />
          </label>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>انصراف</button>
          <button type="submit" className={`btn ${ask.danger ? "btn-danger" : "btn-primary"}`} disabled={!!ask.reasonLabel && reason.trim().length < 2}>{ask.confirm}</button>
        </div>
      </form>
    </div>
  );
}
