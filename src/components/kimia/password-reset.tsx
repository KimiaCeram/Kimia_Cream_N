import { useState } from "react";

/** رمز موقت فقط همین یک بار نشان داده می‌شود. */
export function TempPasswordDialog({ name, password, onClose }: { name: string; password: string; onClose: () => void }) {
  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-night/50 p-4">
      <div role="dialog" aria-modal="true" aria-label="رمز موقت" className="pop-in w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl">
        <h2 className="font-bold">رمز موقت {name}</h2>
        <p dir="ltr" className="mt-3 rounded-xl bg-paper px-3 py-3 text-center font-mono text-xl tracking-widest select-all">{password}</p>
        <p className="mt-3 text-sm text-muted">این رمز دوباره نمایش داده نمی‌شود. آن را فقط به خود کاربر بدهید. او پس از ورود باید رمز تازه بگذارد.</p>
        <div className="mt-4 flex justify-end">
          <button type="button" className="btn btn-primary" onClick={onClose}>یادداشت کردم</button>
        </div>
      </div>
    </div>
  );
}

export function ForcePasswordScreen({ onSave, onCancel }: { onSave: (password: string) => Promise<{ error?: string }>; onCancel: () => void }) {
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid min-h-screen place-items-center bg-paper px-5">
      <form
        className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-card p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (next !== confirm) return setError("تکرار رمز با رمز یکی نیست.");
          setBusy(true);
          setError("");
          const r = await onSave(next);
          setBusy(false);
          if (r.error) setError(r.error);
        }}
      >
        <h1 className="text-lg font-bold">تعیین رمز تازه</h1>
        <p className="text-sm text-muted">با رمز موقت وارد شده‌اید. برای ادامه، رمز تازه بگذارید.</p>
        {error && <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
        <label className="block text-sm">رمز تازه (حداقل ۸ کاراکتر)
          <input type="password" required minLength={8} autoComplete="new-password" dir="ltr" className="field mt-1" value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label className="block text-sm">تکرار رمز تازه
          <input type="password" required minLength={8} autoComplete="new-password" dir="ltr" className="field mt-1" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <button type="submit" disabled={busy} className="btn btn-primary w-full">{busy ? "لطفاً صبر کنید…" : "ذخیره و ورود"}</button>
        <button type="button" disabled={busy} className="btn btn-ghost w-full" onClick={onCancel}>خروج</button>
      </form>
    </div>
  );
}
