export type Role =
  | "admin"
  | "ceo"
  | "salesManager"
  | "finance"
  | "accountant"
  | "sales"
  | "archive"
  | "weighbridge";

export type Slot = "sales" | "salesMgr" | "accountant" | "finance" | "ceo";
export type Step = Slot | "scale" | "done";

export type Staff = {
  id: string;
  name: string;
  personnel: string;
  title: string;
  unit: string;
  username: string;
  role: Role;
  active: boolean;
};

export type Mark = {
  id: string;
  slot: Slot;
  user: string;
  title: string;
  at: string;
  method: "sign" | "stamp";
  dataUrl?: string;
  /** جای ثبت‌شده روی برگه */
  pos?: import("./placement").Pos;
  stale: boolean;
};

export type Hist = { at: string; actor: string; action: string; note: string };
export type FileVersion = { name: string; url: string; at: string; by: string };
export type Attachment = { name: string; dataUrl: string };

export type ExitInfo = {
  driver: string;
  plate: string;
  enteredAt: string;
  leftAt: string;
  tare: number;
  gross: number;
  note: string;
  operator: string;
  /** منبع ثبت وزن: دستی، دستگاه واقعی، یا شبیه‌ساز */
  source?: "manual" | "device" | "simulator";
};

export type CaseFile = {
  id: string;
  createdAt: string;
  createdBy: string;
  route: "normal" | "export";
  needAccountant: boolean;
  needFinance: boolean;
  /** سمت‌هایی که بارگذارنده برای این حواله انتخاب کرده */
  slots?: Slot[];
  policyNote: string;
  note: string;
  originalName: string;
  originalUrl: string;
  versions?: FileVersion[];
  step: Step;
  rejected: boolean;
  rejectReason: string;
  returned: boolean;
  stopped: boolean;
  history: Hist[];
  marks: Mark[];
  attachments: Attachment[];
  messages: { id: string; who: string; at: string; text: string }[];
  exit: ExitInfo | null;
};

export type AppState = {
  session: string | null;
  staff: Staff[];
  cases: CaseFile[];
  notices: { id: string; text: string; at: string; caseId: string; read: boolean }[];
  policy: {
    normal: { accountant: boolean; finance: boolean };
    export: { accountant: boolean; finance: boolean };
  };
};

export const SLOT_LABEL: Record<Slot, string> = {
  sales: "کارشناس فروش",
  salesMgr: "مدیر فروش",
  accountant: "حسابدار فروش",
  finance: "مدیر مالی",
  ceo: "مدیرعامل",
};

export const SLOT_ROLE: Record<Slot, Role> = {
  sales: "sales",
  salesMgr: "salesManager",
  accountant: "accountant",
  finance: "finance",
  ceo: "ceo",
};

/** فقط نقش دقیقِ مرحله‌ی جاری حق تأیید، رد و ارجاع دارد؛ مدیر سیستم هیچ مرحله‌ای ندارد. */
export function canActOnStep(role: Role, step: string): boolean {
  return Object.hasOwn(SLOT_ROLE, step) && SLOT_ROLE[step as Slot] === role;
}

export function pathOf(c: Pick<CaseFile, "needAccountant" | "needFinance" | "slots">): Slot[] {
  const chosen = (Object.keys(SLOT_LABEL) as Slot[]).filter((s) => c.slots?.includes(s));
  if (chosen.length) return chosen;
  const steps: Slot[] = ["sales", "salesMgr"];
  if (c.needAccountant) steps.push("accountant");
  if (c.needFinance) steps.push("finance");
  steps.push("ceo");
  return steps;
}

export function caseStatus(c: CaseFile) {
  if (c.rejected) return "رد شده";
  if (c.stopped) return "متوقف";
  if (c.returned && c.step !== "scale" && c.step !== "done") return "برگشت برای اصلاح";
  if (c.step === "done") return "خروج تکمیل شد";
  if (c.step === "scale") return "آماده باسکول و بایگانی";
  return "در انتظار " + SLOT_LABEL[c.step];
}

export function freshMarks(c: CaseFile) {
  return c.marks.filter((m) => !m.stale);
}

export function approvalsComplete(c: CaseFile) {
  const slots = pathOf(c);
  return slots.every((slot) => freshMarks(c).some((m) => m.slot === slot));
}

export const DEFAULT_POLICY: AppState["policy"] = {
  normal: { accountant: true, finance: true },
  export: { accountant: true, finance: false },
};

/** تاریخ شمسی و ساعت فعلی، مثل 1405/09/13 14:05 */
export function nowStamp() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-u-ca-persian-nu-latn", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const g = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${g("year")}/${g("month")}/${g("day")} ${time}`;
}
