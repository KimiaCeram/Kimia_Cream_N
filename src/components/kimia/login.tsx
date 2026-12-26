import { useState } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import logo from "@/assets/logo.png";
import { SIGNUP_ROLES } from "@/lib/app/accounts";
import type { Role } from "@/lib/app/model";

export type Registration = { name: string; username: string; password: string; confirm: string; role: Role };

export function AuthScreen(props: {
  mode: "login" | "signup";
  setMode: (m: "login" | "signup") => void;
  user: string;
  setUser: (v: string) => void;
  pass: string;
  setPass: (v: string) => void;
  remember: boolean;
  setRemember: (v: boolean) => void;
  reg: Registration;
  setReg: (r: Registration) => void;
  busy: boolean;
  error: string;
  onSubmit: () => void;
}) {
  const { mode, reg, setReg, busy } = props;
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState(false);
  const type = show ? "text" : "password";
  const eye = (
    <button type="button" onClick={() => setShow(!show)} aria-label={show ? "مخفی کردن رمز" : "نمایش رمز"} aria-pressed={show} className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-muted">
      {show ? <EyeOff size={17} /> : <Eye size={17} />}
    </button>
  );
  return (
    <div className="grid min-h-screen bg-card lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-night p-12 text-white lg:flex">
        <div aria-hidden className="absolute -bottom-40 -left-40 h-[30rem] w-[30rem] rotate-45 border border-white/10" />
        <div aria-hidden className="absolute -bottom-28 -left-28 h-[22rem] w-[22rem] rotate-45 bg-clay/40" />
        <p className="text-sm tracking-wide text-white/70" dir="ltr" style={{ textAlign: "right" }}>Kimia Ceram Tile</p>
        <div className="relative">
          <h2 className="text-3xl font-bold leading-relaxed">گردش دیجیتال حواله</h2>
          <p className="mt-3 max-w-md text-sm leading-8 text-white/75">تصویر یا PDF حواله بارگذاری می‌شود، مسئولان تأیید می‌کنند و همان پرونده به باسکول و بایگانی فروش می‌رود.</p>
        </div>
        <p className="relative text-xs text-white/50">دسترسی فقط برای کارکنان تأییدشده</p>
      </aside>
      <main className="grid place-items-center px-5 py-8">
        <form
          className="pop-in w-full max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) props.onSubmit();
          }}
        >
          <img src={logo} alt="Kimia Ceram Tile" className="mx-auto h-28 w-auto" />
          <h1 className="mt-4 text-center text-xl font-bold">پنل هوشمند کیمیا سرام</h1>
          <div className="mt-5 mb-4 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1 text-sm">
            {(["login", "signup"] as const).map((m) => (
              <button key={m} type="button" onClick={() => props.setMode(m)} className={`rounded-lg py-2 ${mode === m ? "bg-card font-semibold text-clay shadow-sm" : "text-muted"}`}>
                {m === "login" ? "ورود" : "ثبت‌نام"}
              </button>
            ))}
          </div>
          {props.error && <p role="alert" className="pop-in mb-3 rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad">{props.error}</p>}
          <div className="space-y-3">
            {mode === "login" ? (
              <>
                <label className="block text-sm">نام کاربری
                  <input required value={props.user} onChange={(e) => props.setUser(e.target.value)} autoComplete="username" dir="ltr" className="field mt-1" />
                </label>
                <label className="block text-sm">رمز عبور
                  <span className="relative mt-1 block">
                    <input required type={type} value={props.pass} onChange={(e) => props.setPass(e.target.value)} autoComplete="current-password" dir="ltr" className="field !pr-10" />
                    {eye}
                  </span>
                </label>
                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={props.remember} onChange={(e) => props.setRemember(e.target.checked)} /> مرا به خاطر بسپار</label>
                  <button type="button" className="text-clay" onClick={() => setHelp(!help)} aria-expanded={help}>بازیابی رمز عبور</button>
                </div>
                {help && <p className="pop-in rounded-xl bg-paper px-3 py-2 text-xs text-muted">حساب‌ها با نام کاربری ساخته می‌شوند و ایمیل ندارند. از مدیر سیستم بخواهید رمز موقت بسازد؛ پس از ورود با آن، رمز تازه می‌گذارید.</p>}
              </>
            ) : (
              <>
                <input required value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} placeholder="نام و نام خانوادگی" autoComplete="name" className="field" />
                <input required value={reg.username} onChange={(e) => setReg({ ...reg, username: e.target.value })} placeholder="نام کاربری (انگلیسی)" autoComplete="username" dir="ltr" className="field text-right" />
                <select value={reg.role} onChange={(e) => setReg({ ...reg, role: e.target.value as Role })} className="field" aria-label="نقش درخواستی">
                  {SIGNUP_ROLES.map((r) => <option key={r.role} value={r.role}>{r.title}</option>)}
                </select>
                <span className="relative block">
                  <input type={type} minLength={8} required value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} placeholder="رمز عبور (حداقل ۸ کاراکتر)" autoComplete="new-password" dir="ltr" className="field !pr-10 text-right" />
                  {eye}
                </span>
                <input type={type} minLength={8} required value={reg.confirm} onChange={(e) => setReg({ ...reg, confirm: e.target.value })} placeholder="تکرار رمز عبور" autoComplete="new-password" dir="ltr" className="field text-right" />
              </>
            )}
          </div>
          <button disabled={busy} className="btn btn-primary mt-4 w-full !py-2.5" type="submit">
            {busy && <LoaderCircle size={16} className="animate-spin" />}
            {busy ? "لطفاً صبر کنید…" : mode === "login" ? "ورود" : "ساخت حساب و ورود"}
          </button>
          <p className="mt-3 text-center text-xs text-muted">{mode === "signup" ? "حساب جدید پس از تأیید مدیر سیستم فعال می‌شود." : "با همان نام کاربری و رمز، روی همه دستگاه‌ها وارد شوید."}</p>
        </form>
      </main>
    </div>
  );
}
