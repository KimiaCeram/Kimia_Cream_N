import type { ReactNode } from "react";
import { Archive, Bell, Clock, FileText, Inbox } from "lucide-react";
import type { AppState, CaseFile } from "@/lib/app/model";
import { dateKey, fa, Panel, StatusBadge } from "./ui";

export function Dashboard(props: {
  cases: CaseFile[];
  attention: CaseFile[];
  notices: AppState["notices"];
  quick: { label: string; icon: ReactNode; run: () => void }[];
  name: string;
  onOpen: (id: string) => void;
  onList: (page: "cases" | "inbox" | "archive") => void;
  onNotices: () => void;
}) {
  const { cases } = props;
  const open = (c: CaseFile) => !c.rejected && !c.stopped;
  const stats = [
    { label: "پرونده‌های فعال", value: cases.filter((c) => open(c) && c.step !== "done").length, icon: <FileText size={20} />, page: "cases" as const },
    { label: "حواله‌های ثبت‌شده", value: cases.length, icon: <Inbox size={20} />, page: "cases" as const },
    { label: "منتظر تأیید", value: cases.filter((c) => open(c) && c.step !== "done" && c.step !== "scale").length, icon: <Clock size={20} />, page: "inbox" as const },
    { label: "بایگانی‌شده", value: cases.filter((c) => c.step === "scale" || c.step === "done").length, icon: <Archive size={20} />, page: "archive" as const },
  ];
  const activity = cases
    .flatMap((c) => c.history.map((h, i) => ({ ...h, id: c.id, key: c.id + i })))
    .sort((a, b) => dateKey(b.at).localeCompare(dateKey(a.at)))
    .slice(0, 8);
  const unread = props.notices.filter((n) => !n.read).slice(0, 5);
  const empty = (t: string) => <p className="py-4 text-center text-sm text-muted">{t}</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{props.name}، خوش آمدید.</p>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => props.onList(s.page)} className="rounded-2xl border border-line bg-card p-4 text-right">
            <span className="mb-2 inline-grid h-10 w-10 place-items-center rounded-xl bg-clay-soft text-clay">{s.icon}</span>
            <span className="block text-sm text-muted">{s.label}</span>
            <span className="block text-2xl font-bold">{fa(s.value)}</span>
          </button>
        ))}
      </div>
      <Panel title="دسترسی سریع">
        <div className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2">
          {props.quick.map((q) => (
            <button key={q.label} type="button" onClick={q.run} className="btn btn-ghost">{q.icon}{q.label}</button>
          ))}
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`کارهای نیازمند رسیدگی (${fa(props.attention.length)})`}>
          {!props.attention.length && empty("کاری در انتظار شما نیست.")}
          {props.attention.slice(0, 6).map((c) => (
            <button key={c.id} type="button" onClick={() => props.onOpen(c.id)} className="flex w-full items-center justify-between gap-2 border-t border-line py-2.5 text-sm first:border-0">
              <span className="font-medium">{c.id}</span>
              <StatusBadge c={c} />
            </button>
          ))}
        </Panel>
        <Panel title="اعلان‌ها" action={<button type="button" className="text-sm text-clay" onClick={props.onNotices}>همه</button>}>
          {!unread.length && empty("اعلان خوانده‌نشده‌ای ندارید.")}
          {unread.map((n) => (
            <button key={n.id} type="button" onClick={() => (n.caseId ? props.onOpen(n.caseId) : props.onNotices())} className="flex w-full items-start gap-2 border-t border-line py-2.5 text-right text-sm first:border-0">
              <Bell size={15} className="mt-1 shrink-0 text-clay" />
              <span>{n.text}<span className="block text-xs text-muted">{n.at}</span></span>
            </button>
          ))}
        </Panel>
      </div>
      <Panel title="آخرین فعالیت‌ها">
        {!activity.length && empty("هنوز فعالیتی ثبت نشده است.")}
        {activity.map((a) => (
          <button key={a.key} type="button" onClick={() => props.onOpen(a.id)} className="flex w-full flex-wrap items-center justify-between gap-x-3 border-t border-line py-2 text-right text-sm first:border-0">
            <span><b className="font-semibold">{a.actor}</b> — {a.action} <span className="text-muted">({a.id})</span></span>
            <span className="text-xs text-muted">{a.at}</span>
          </button>
        ))}
      </Panel>
    </div>
  );
}
