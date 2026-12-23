import { ApiError, assertWeights } from "./security";
import { approvalsComplete, pathOf, SLOT_ROLE, type CaseFile, type Staff, type AppState, type Slot } from "../../src/lib/app/model";

const deny = (): never => { throw new ApiError(403, "این تغییر برای نقش شما مجاز نیست.", "FORBIDDEN"); };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const cleanAttachment = (a: CaseFile["attachments"][number]) => ({ name: String(a?.name ?? "").slice(0, 200), dataUrl: a?.dataUrl });
const stamp = () => new Date().toLocaleString("fa-IR", { timeZone: "Asia/Tehran" });

/** تنها تغییرهایی را می‌پذیرد که مرحله‌ی تأیید را دور نمی‌زنند. */
export function guardCase(me: Staff, old: CaseFile | null, c: CaseFile, policy: AppState["policy"]): CaseFile {
  const log = (action: string, note: string) => ({ at: stamp(), actor: me.name, action, note });
  if (!old) {
    if (!["admin", "sales", "salesManager"].includes(me.role)) deny();
    const override = me.role === "admin" || me.role === "salesManager";
    const rule = policy[c.route === "export" ? "export" : "normal"];
    return {
      ...c,
      createdBy: me.name,
      versions: [],
      needAccountant: override ? !!c.needAccountant : rule.accountant,
      needFinance: override ? !!c.needFinance : rule.finance,
      step: "salesMgr", rejected: false, rejectReason: "", returned: false, stopped: false, exit: null,
      marks: [{ id: "m" + Date.now(), slot: "sales", user: me.name, title: me.title, at: stamp(), method: "stamp", stale: false }],
      history: [log("بارگذاری تصویر حواله", c.originalName)],
      attachments: (c.attachments ?? []).map(cleanAttachment), messages: [],
    };
  }
  const next: CaseFile = { ...old };
  // پیام و پیوست: فقط افزودن
  const newMessages = (c.messages ?? []).filter((m) => !old.messages.some((x) => x.id === m.id));
  next.messages = [...old.messages, ...newMessages.map((m) => ({ ...m, who: me.name }))];
  next.attachments = [...old.attachments, ...(c.attachments ?? []).slice(old.attachments.length).map(cleanAttachment)];
  const open = !old.rejected && !old.stopped;
  if (c.exit && !old.exit) {
    if (!(me.role === "admin" || me.role === "weighbridge") || !open || old.returned || old.step !== "scale" || !approvalsComplete(old)) deny();
    assertWeights(c.exit.tare, c.exit.gross);
    next.step = "done";
    next.exit = { ...c.exit, operator: me.name };
    next.history = [...old.history, log("تأیید خروج", String(c.exit.gross - c.exit.tare))];
  } else if (c.step !== old.step) {
    // ارجاع: فقط به مرحله‌ی قبل و فقط توسط مسئول مرحله‌ی فعلی
    const path = pathOf(old);
    const from = path.indexOf(old.step as Slot);
    const to = path.indexOf(c.step as Slot);
    if (!open || to < 0 || to >= from || !(me.role === "admin" || me.role === SLOT_ROLE[old.step as Slot])) deny();
    next.step = c.step;
    next.marks = old.marks.map((m) => (path.indexOf(m.slot) >= to ? { ...m, stale: true } : m));
    next.history = [...old.history, log("ارجاع", c.history.at(-1)?.note ?? "")];
  } else if (same(next.messages, old.messages) && same(next.attachments, old.attachments)) {
    deny();
  }
  return next;
}
