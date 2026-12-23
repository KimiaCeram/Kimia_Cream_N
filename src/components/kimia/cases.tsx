import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Download, Printer } from "lucide-react";
import { approvalsComplete, caseStatus, type CaseFile } from "@/lib/app/model";
import { exportCasesCsv, exportCasesXlsx } from "@/lib/export-xlsx";
import { dateKey, fa, StatusBadge } from "./ui";

const PAGE_SIZE = 10;
type SortKey = "id" | "createdAt" | "createdBy" | "route" | "status";

const value = (c: CaseFile, k: SortKey) => (k === "status" ? caseStatus(c) : k === "createdAt" ? dateKey(c.createdAt) : c[k]);
const canPrint = () => typeof __APP_TARGET__ === "undefined" || __APP_TARGET__ !== "android";

/** جدول پرونده‌ها با جست‌وجو، فیلتر، مرتب‌سازی و صفحه‌بندی. `documents` نمای حواله‌ها است. */
export function CasesTable({ rows, onOpen, documents = false }: { rows: CaseFile[]; onOpen: (id: string) => void; documents?: boolean }) {
  const [num, setNum] = useState("");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [by, setBy] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "createdAt", dir: -1 });
  const [page, setPage] = useState(0);

  const day = (v: string) => dateKey(v).slice(0, 8);
  const list = rows
    .filter(
      (c) =>
        c.id.toLowerCase().includes(num.trim().toLowerCase()) &&
        `${c.note} ${c.originalName}`.toLowerCase().includes(text.trim().toLowerCase()) &&
        (!from.trim() || day(c.createdAt) >= day(from)) &&
        (!to.trim() || day(c.createdAt) <= day(to)) &&
        (!status || caseStatus(c) === status) &&
        (!by || c.createdBy === by),
    )
    .sort((a, b) => String(value(a, sort.key)).localeCompare(String(value(b, sort.key)), "fa", { numeric: true }) * sort.dir);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = list.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const filter = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setPage(0);
  };

  const columns: [SortKey, string][] = [["id", "شماره پرونده"], ["createdAt", "تاریخ"], ["createdBy", "ثبت‌کننده"], ["route", "نوع"], ["status", "وضعیت"]];
  const docCell = (c: CaseFile) => (
    <span className="text-xs">
      <span className="block max-w-48 truncate" dir="ltr" title={c.originalName}>{c.originalName}</span>
      <span className="text-muted">{fa((c.versions?.length ?? 0) + 1)} نسخه · {approvalsComplete(c) ? "مهر و امضا کامل" : "در جریان تأیید"}</span>
    </span>
  );

  const table = (items: CaseFile[], interactive: boolean): ReactNode => (
    <table className="w-full min-w-[640px] text-sm">
      <thead className="bg-paper text-muted">
        <tr>
          {columns.map(([k, label]) => (
            <th key={k} className="px-3 py-2.5 text-right" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
              <button type="button" className="inline-flex items-center gap-1 whitespace-nowrap font-semibold" onClick={() => setSort({ key: k, dir: sort.key === k ? (-sort.dir as 1 | -1) : 1 })}>
                {label}
                {interactive && sort.key === k && (sort.dir === 1 ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
              </button>
            </th>
          ))}
          {documents && <th className="px-3 py-2.5 text-right">سند</th>}
          {interactive && <th />}
        </tr>
      </thead>
      <tbody>
        {items.map((c) => (
          <tr key={c.id} className="border-t border-line">
            <td className="px-3 py-2.5 font-semibold whitespace-nowrap" dir="ltr" style={{ textAlign: "right" }}>{c.id}</td>
            <td className="px-3 py-2.5 whitespace-nowrap">{c.createdAt}</td>
            <td className="px-3 py-2.5">{c.createdBy}</td>
            <td className="px-3 py-2.5">{c.route === "export" ? "صادراتی" : "عادی"}</td>
            <td className="px-3 py-2.5"><StatusBadge c={c} /></td>
            {documents && <td className="px-3 py-2.5">{docCell(c)}</td>}
            {interactive && (
              <td className="px-3 py-2.5 text-left"><button type="button" className="btn btn-ghost !px-3 !py-1 whitespace-nowrap" onClick={() => onOpen(c.id)}>جزئیات</button></td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-3">
      <div className="no-print grid grid-cols-2 gap-2 rounded-2xl border border-line bg-card p-3 md:grid-cols-3 xl:grid-cols-6">
        <input className="field" placeholder="شماره پرونده" aria-label="شماره پرونده" value={num} onChange={filter(setNum)} />
        <input className="field" placeholder="توضیح یا نام فایل" aria-label="توضیح یا نام فایل" value={text} onChange={filter(setText)} />
        <input className="field" placeholder="از تاریخ ۱۴۰۵/۰۱/۰۱" aria-label="از تاریخ" value={from} onChange={filter(setFrom)} />
        <input className="field" placeholder="تا تاریخ" aria-label="تا تاریخ" value={to} onChange={filter(setTo)} />
        <select className="field" aria-label="وضعیت" value={status} onChange={filter(setStatus)}>
          <option value="">همه وضعیت‌ها</option>
          {[...new Set(rows.map(caseStatus))].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="field" aria-label="ثبت‌کننده" value={by} onChange={filter(setBy)}>
          <option value="">همه ثبت‌کنندگان</option>
          {[...new Set(rows.map((c) => c.createdBy))].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">{fa(list.length)} مورد</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" disabled={!list.length} onClick={() => exportCasesXlsx(list)}><Download size={15} />Excel</button>
          <button type="button" className="btn btn-ghost" disabled={!list.length} onClick={() => exportCasesCsv(list)}>CSV</button>
          {canPrint() && <button type="button" className="btn btn-ghost" disabled={!list.length} onClick={() => window.print()}><Printer size={15} />چاپ / PDF</button>}
        </div>
      </div>
      {!list.length ? (
        <p className="rounded-2xl border border-line bg-card p-8 text-center text-sm text-muted">موردی در این فهرست نیست.</p>
      ) : (
        <>
          <div className="no-print hidden overflow-x-auto rounded-2xl border border-line bg-card md:block">{table(shown, true)}</div>
          <ul className="no-print space-y-2 md:hidden">
            {shown.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c.id)} className="w-full rounded-2xl border border-line bg-card p-3 text-right text-sm">
                  <span className="flex items-center justify-between gap-2"><b dir="ltr">{c.id}</b><StatusBadge c={c} /></span>
                  <span className="mt-1 block text-xs text-muted">{c.createdAt} · {c.createdBy} · {c.route === "export" ? "صادراتی" : "عادی"}</span>
                  {documents && <span className="mt-1 block">{docCell(c)}</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="print-only">{table(list, false)}</div>
        </>
      )}
      {pages > 1 && (
        <div className="no-print flex items-center justify-center gap-3 text-sm">
          <button type="button" className="btn btn-ghost" disabled={current === 0} onClick={() => setPage(current - 1)}>قبلی</button>
          <span>صفحه {fa(current + 1)} از {fa(pages)}</span>
          <button type="button" className="btn btn-ghost" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>بعدی</button>
        </div>
      )}
    </div>
  );
}
