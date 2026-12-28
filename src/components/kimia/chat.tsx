import { useCallback, useEffect, useState } from "react";
import type { Staff } from "@/lib/app/model";
import { cloudEnabled } from "@/lib/cloud/client";
import { fetchChats, sendChat } from "@/lib/cloud/sync";

type Msg = Awaited<ReturnType<typeof fetchChats>>[number];

export function Chat({ me, staff }: { me: string; staff: Staff[] }) {
  const [to, setTo] = useState("all");
  const [all, setAll] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetchChats().then((m) => { setAll(m); setError(""); }).catch((e) => setError("دریافت پیام‌ها انجام نشد: " + e.message));
  }, []);
  useEffect(() => {
    if (!cloudEnabled) return;
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);
  if (!cloudEnabled) return <p className="text-sm text-muted">گفتگو فقط با اتصال به سرور کار می‌کند.</p>;
  const shown = all.filter((m) => (to === "all" ? m.recipient === "all" : (m.sender === me && m.recipient === to) || (m.sender === to && m.recipient === me)));
  const nameOf = (id: string) => staff.find((s) => s.id === id)?.name ?? "کاربر";
  return (
    <section className="max-w-2xl space-y-3 rounded-2xl border border-line bg-card p-4">
      <label className="block text-sm">گفتگو با
        <select value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-line px-2 py-2">
          <option value="all">همه‌ی همکاران</option>
          {staff.filter((s) => s.active && s.id !== me).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.title})</option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-sm text-clay">{error}</p>}
      <div className="flex h-96 flex-col-reverse overflow-y-auto">
        <div className="space-y-2">
          {!shown.length && <p className="text-sm text-muted">هنوز پیامی نیست.</p>}
          {shown.map((m) => (
            <div key={m.id} className={`w-fit max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.sender === me ? "bg-night text-card" : "ms-auto bg-paper"}`}>
              <div className="text-xs opacity-70">{nameOf(m.sender)} · {new Date(m.at).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" })}</div>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
            </div>
          ))}
        </div>
      </div>
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim() || busy) return;
        setBusy(true);
        try { await sendChat(to, text); setText(""); load(); }
        catch (err) { setError("پیام ارسال نشد: " + (err as Error).message); }
        setBusy(false);
      }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="متن پیام" placeholder="پیام…" className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm" />
        <button disabled={busy} className="rounded-lg bg-clay px-4 py-2 text-sm text-card" type="submit">ارسال</button>
      </form>
    </section>
  );
}
