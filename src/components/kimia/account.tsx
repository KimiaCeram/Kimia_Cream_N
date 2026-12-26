import { useState } from "react";
import type { CaseFile, Role, Staff } from "@/lib/app/model";
import { dateKey, fa, Panel, type Ask } from "./ui";

export function StaffManager(props: {
  staff: Staff[];
  cases: CaseFile[];
  meId: string;
  nav: { label: string; roles: Role[] }[];
  ask: (a: Ask) => void;
  onToggle: (id: string) => void;
  onReset?: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const rows = props.staff.filter(
    (s) => `${s.name} ${s.username} ${s.title} ${s.unit}`.toLowerCase().includes(q.trim().toLowerCase()) && (!state || String(s.active) === state),
  );
  const who = props.staff.find((s) => s.id === sel);
  const activity = who
    ? props.cases
        .flatMap((c) => c.history.filter((h) => h.actor === who.name).map((h) => ({ ...h, id: c.id })))
        .sort((a, b) => dateKey(b.at).localeCompare(dateKey(a.at)))
        .slice(0, 20)
    : [];
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_220px]">
        <input className="field" placeholder="جست‌وجوی نام، نام کاربری، نقش یا واحد" aria-label="جست‌وجوی کاربر" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field" aria-label="وضعیت حساب" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">همه حساب‌ها</option>
          <option value="true">فعال</option>
          <option value="false">غیرفعال / در انتظار تأیید</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-card">
        <table className="staff-table w-full min-w-[640px] text-sm">
          <thead className="bg-paper">
            <tr>{["نام", "نام کاربری", "نقش", "واحد", "وضعیت حساب", ""].map((h) => <th key={h} className="px-3 py-2.5 text-right">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="px-3 py-2.5 font-medium">{s.name}</td>
                <td className="px-3 py-2.5" dir="ltr" style={{ textAlign: "right" }}>{s.username}</td>
                <td className="px-3 py-2.5">{s.title}</td>
                <td className="px-3 py-2.5">{s.unit}</td>
                <td className="px-3 py-2.5">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap ${s.active ? "bg-ok-soft text-ok" : "bg-wait-soft text-wait"}`}>{s.active ? "فعال" : "غیرفعال / در انتظار تأیید"}</span>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex justify-end gap-2">
                    {props.onReset && s.id !== props.meId && s.active && (
                      <button
                        type="button"
                        className="btn btn-ghost !px-3 !py-1 whitespace-nowrap"
                        onClick={() => props.ask({ title: "بازنشانی رمز", text: `رمز ${s.name} عوض می‌شود و از همه‌ی دستگاه‌ها خارج می‌شود. پیش از ادامه مطمئن شوید درخواست از خود اوست.`, confirm: "رمز موقت ساخته شود", danger: true, run: () => props.onReset?.(s.id) })}
                      >
                        بازنشانی رمز
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost !px-3 !py-1" onClick={() => setSel(sel === s.id ? null : s.id)}>سوابق</button>
                    {s.id !== props.meId && (
                      <button
                        type="button"
                        className="btn btn-ghost !px-3 !py-1 whitespace-nowrap"
                        onClick={() => props.ask({ title: s.active ? "غیرفعال‌سازی کاربر" : "فعال‌سازی کاربر", text: `${s.name} (${s.title})`, confirm: s.active ? "غیرفعال شود" : "فعال شود", danger: s.active, run: () => props.onToggle(s.id) })}
                      >
                        {s.active ? "غیرفعال‌سازی" : "فعال‌سازی"}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {who && (
        <Panel title={`سوابق فعالیت ${who.name} در پرونده‌ها`}>
          {!activity.length && <p className="text-sm text-muted">فعالیتی ثبت نشده است.</p>}
          {activity.map((a, i) => <p key={i} className="border-t border-line py-1.5 text-sm first:border-0">{a.at} — {a.action} ({a.id})</p>)}
        </Panel>
      )}
      <Panel title="دسترسی نقش‌ها (فقط نمایش)">
        <div className="space-y-1 text-sm">
          {[...new Map(props.staff.map((s) => [s.role, s.title])).entries()].map(([role, title]) => (
            <p key={role}><b className="font-semibold">{title}:</b> <span className="text-muted">{props.nav.filter((n) => n.roles.includes(role)).map((n) => n.label).join("، ")}</span></p>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function Profile({ me }: { me: Staff }) {
  const items = [["نام و نام خانوادگی", me.name], ["نام کاربری", me.username], ["نقش", me.title], ["واحد سازمانی", me.unit], ["شماره پرسنلی", fa(Number(me.personnel) || 0)], ["وضعیت حساب", me.active ? "فعال" : "غیرفعال"]];
  return (
    <Panel title="پروفایل من" className="max-w-xl">
      <dl className="divide-y divide-line text-sm">
        {items.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2.5"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>
    </Panel>
  );
}

export function ChangePassword({ onSave }: { onSave: (next: string, old: string) => Promise<{ error?: string }> }) {
  const [f, setF] = useState({ old: "", next: "", confirm: "" });
  const [msg, setMsg] = useState({ ok: false, text: "" });
  const [busy, setBusy] = useState(false);
  const input = (key: keyof typeof f, label: string, auto: string) => (
    <label className="block text-sm">{label}
      <input type="password" required minLength={key === "old" ? undefined : 8} autoComplete={auto} dir="ltr" className="field mt-1" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </label>
  );
  return (
    <Panel title="تغییر رمز عبور" className="max-w-md">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (f.next.length < 8) return setMsg({ ok: false, text: "رمز عبور باید حداقل ۸ کاراکتر باشد." });
          if (f.next !== f.confirm) return setMsg({ ok: false, text: "تکرار رمز با رمز یکی نیست." });
          setBusy(true);
          const r = await onSave(f.next, f.old);
          setBusy(false);
          setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "رمز عبور تغییر کرد." });
          if (!r.error) setF({ old: "", next: "", confirm: "" });
        }}
      >
        {input("old", "رمز فعلی", "current-password")}
        {input("next", "رمز جدید", "new-password")}
        {input("confirm", "تکرار رمز جدید", "new-password")}
        {msg.text && <p role="status" className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{msg.text}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "در حال ثبت…" : "ثبت رمز جدید"}</button>
      </form>
    </Panel>
  );
}
