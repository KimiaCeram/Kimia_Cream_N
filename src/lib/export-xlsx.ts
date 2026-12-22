import * as XLSX from "xlsx";
import { reportSaveError, saveFile } from "@/lib/save-file";
import { caseStatus, freshMarks, SLOT_LABEL, type CaseFile } from "@/lib/app/model";

/** خروجی واقعی Excel (.xlsx) از لیست پرونده‌ها */
export function exportCasesXlsx(rows: CaseFile[], filename = "kimia-ceram-report.xlsx") {
  const headers = [
    "شناسه",
    "تاریخ ایجاد",
    "ایجادکننده",
    "نوع",
    "وضعیت",
    "مرحله فعلی",
    "نیاز به حسابدار",
    "نیاز به مدیر مالی",
    "تأییدهای ثبت‌شده",
    "آخرین اقدام",
    "راننده",
    "پلاک",
    "وزن خالص (کیلوگرم)",
    "ورود باسکول",
    "خروج باسکول",
    "توضیح",
  ];

  const data = rows.map((c) => {
    const marks = freshMarks(c)
      .map((m) => `${SLOT_LABEL[m.slot] ?? m.slot} (${m.method === "sign" ? "امضا" : "مهر"})`)
      .join("؛ ");
    const lastHist = c.history?.[c.history.length - 1];
    const stepLabel =
      c.step === "scale"
        ? "باسکول"
        : c.step === "done"
          ? "تکمیل"
          : (SLOT_LABEL as Record<string, string>)[c.step] ?? c.step;

    return [
      c.id,
      c.createdAt,
      c.createdBy,
      c.route === "export" ? "صادراتی" : "عادی",
      caseStatus(c),
      stepLabel,
      c.needAccountant ? "بله" : "خیر",
      c.needFinance ? "بله" : "خیر",
      marks || "—",
      lastHist ? `${lastHist.action} — ${lastHist.actor} (${lastHist.at})` : "—",
      c.exit?.driver ?? "",
      c.exit?.plate ?? "",
      c.exit ? c.exit.gross - c.exit.tare : "",
      c.exit?.enteredAt ?? "",
      c.exit?.leftAt ?? "",
      c.note ?? "",
    ];
  });

  const sheet = XLSX.utils.aoa_to_sheet([headers, ...data]);

  // عرض تقریبی ستون‌ها
  sheet["!cols"] = headers.map((h, i) => {
    const maxLen = Math.max(h.length, ...data.map((r) => String(r[i] ?? "").length));
    return { wch: Math.min(Math.max(maxLen + 2, 10), 40) };
  });

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "پرونده‌ها");

  // برگه خلاصه
  const summary = [
    ["گزارش سامانه کیمیا سرام"],
    ["تعداد کل", rows.length],
    ["عادی", rows.filter((c) => c.route === "normal").length],
    ["صادراتی", rows.filter((c) => c.route === "export").length],
    ["رد شده", rows.filter((c) => c.rejected).length],
    ["متوقف", rows.filter((c) => c.stopped).length],
    ["خروج تکمیل‌شده", rows.filter((c) => c.step === "done").length],
    ["آماده باسکول", rows.filter((c) => c.step === "scale").length],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summary);
  summarySheet["!cols"] = [{ wch: 24 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(book, summarySheet, "خلاصه");

  const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" });
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  saveFile(new Blob([bytes], { type }), filename).catch(reportSaveError);
}

/** خروجی CSV با BOM برای سازگاری با اکسل فارسی (اختیاری) */
export function exportCasesCsv(rows: CaseFile[], filename = "kimia-ceram-report.csv") {
  const head = [
    "شناسه",
    "تاریخ ایجاد",
    "ایجادکننده",
    "نوع",
    "وضعیت",
    "راننده",
    "پلاک",
    "وزن خالص (کیلوگرم)",
    "ورود",
    "خروج",
    "توضیح",
  ];
  const q = (v: unknown) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = rows.map((c) =>
    [
      c.id,
      c.createdAt,
      c.createdBy,
      c.route === "export" ? "صادراتی" : "عادی",
      caseStatus(c),
      c.exit?.driver,
      c.exit?.plate,
      c.exit ? c.exit.gross - c.exit.tare : "",
      c.exit?.enteredAt,
      c.exit?.leftAt,
      c.note,
    ]
      .map(q)
      .join(","),
  );
  const blob = new Blob(["\ufeff" + [head.map(q).join(","), ...lines].join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  saveFile(blob, filename).catch(reportSaveError);
}
