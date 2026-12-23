export type Pos = { x: number; y: number; w: number; h: number; r: number };

/** خطاهای قابل‌نمایش به کلاینت؛ جزئیات داخلی فقط در لاگ سرور. */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export const conflict = () =>
  new ApiError(409, "این پرونده هم‌زمان توسط شخص دیگری تغییر کرد. دوباره تلاش کنید.", "CONFLICT");

const MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
/** حدود ۱٫۵ مگابایت تصویر رمزگشایی‌شده */
export const MAX_IMAGE_BYTES = 1_500_000;

/**
 * مختصات placement.ts نسبت به تصویر است:
 * x,y مرکز (۰ تا ۱)، w,h نسبت به ابعاد تصویر، r زاویه به درجه.
 */
export function validatePos(pos: unknown): Pos | undefined {
  if (pos == null) return undefined;
  if (typeof pos !== "object") throw new ApiError(400, "مختصات امضا نامعتبر است.", "INVALID_POS");
  const p = pos as Record<string, unknown>;
  const nums = ["x", "y", "w", "h", "r"].map((k) => {
    const n = p[k];
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new ApiError(400, "مختصات امضا نامعتبر است.", "INVALID_POS");
    }
    return n;
  });
  const [x, y, w, h, r] = nums;
  // کنترل محدوده‌ی واقعی کادر پس از چرخش، نه فقط مرکز و ابعاد جداگانه.
  if (x < 0 || y < 0 || x > 1 || y > 1 || w <= 0 || h <= 0 || w > 1 || h > 1 || r < -360 || r > 360) {
    throw new ApiError(400, "مختصات امضا خارج از محدوده برگه است.", "INVALID_POS");
  }
  const angle = (r * Math.PI) / 180;
  const halfW = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2;
  const halfH = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2;
  const epsilon = 1e-9;
  if (x - halfW < -epsilon || x + halfW > 1 + epsilon || y - halfH < -epsilon || y + halfH > 1 + epsilon) {
    throw new ApiError(400, "کادر امضا باید کاملاً داخل محدوده برگه باشد.", "INVALID_POS");
  }
  return { x, y, w, h, r };
}

export function validateMethod(method: unknown): "stamp" | "sign" {
  if (method !== "stamp" && method !== "sign") {
    throw new ApiError(400, "درخواست نامعتبر است.", "INVALID_METHOD");
  }
  return method;
}

/** data URL تصویر را اعتبارسنجی می‌کند. نبودن مقدار مجاز است (مهر سیستمی). */
export function validateImageDataUrl(dataUrl: unknown): string | undefined {
  if (dataUrl == null || dataUrl === "") return undefined;
  if (typeof dataUrl !== "string") throw new ApiError(400, "تصویر امضا نامعتبر است.", "INVALID_IMAGE");
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl.trim());
  if (!m || !MIME.has(m[1])) throw new ApiError(400, "نوع تصویر امضا مجاز نیست.", "INVALID_IMAGE");
  const b64 = m[2].replace(/\s/g, "");
  if (b64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(b64)) {
    throw new ApiError(400, "داده تصویر ناقص است.", "INVALID_IMAGE");
  }
  let bytes: number;
  try {
    bytes = Buffer.from(b64, "base64").length;
  } catch {
    throw new ApiError(400, "داده تصویر ناقص است.", "INVALID_IMAGE");
  }
  if (bytes <= 0 || bytes > MAX_IMAGE_BYTES) {
    throw new ApiError(400, "حجم تصویر امضا بیش از حد مجاز است.", "IMAGE_TOO_LARGE");
  }
  return `data:${m[1]};base64,${b64}`;
}

export type ReturnCheck = {
  needAccountant: boolean;
  needFinance: boolean;
  step: string;
};

/**
 * برگشت فقط به مرحله‌ای که در مسیر واقعی پرونده است و اکیداً قبل از مرحله فعلی است.
 */
function approvalPath(needAccountant: boolean, needFinance: boolean): string[] {
  const path = ["sales", "salesMgr"];
  if (needAccountant) path.push("accountant");
  if (needFinance) path.push("finance");
  path.push("ceo");
  return path;
}

export function assertCanReturn(c: ReturnCheck, toSlot: string): { path: string[]; toIdx: number } {
  const path = approvalPath(!!c.needAccountant, !!c.needFinance);
  const fromIdx = path.indexOf(c.step);
  const toIdx = path.indexOf(toSlot);
  if (fromIdx < 0 || toIdx < 0) {
    throw new ApiError(400, "مقصد برگشت در مسیر تأیید این پرونده نیست.", "INVALID_SLOT");
  }
  if (toIdx >= fromIdx) {
    throw new ApiError(400, "فقط برگشت به مرحله قبلی مجاز است.", "INVALID_SLOT");
  }
  return { path, toIdx };
}

export function marksAfterReturn<T extends { slot: string; stale: boolean }>(
  marks: T[],
  path: string[],
  toIdx: number,
): T[] {
  return marks.map((m) => {
    const mIdx = path.indexOf(m.slot);
    if (mIdx >= toIdx && mIdx !== -1 && !m.stale) return { ...m, stale: true };
    return m;
  });
}

/** شناسه ردیف قفل نسخه؛ یکتا بودن آن در Appwrite ادعای اتمی نسخه است. */
export function revisionRowId(caseId: string, rev: number): string {
  let h = 2166136261;
  for (let i = 0; i < caseId.length; i++) {
    h ^= caseId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).padStart(8, "0");
  return `rv${hex}_${rev}`;
}

export const BOOTSTRAP_ROW_ID = "bootstrap-admin";

export type NoticeShape = { id: string; text: string; at: string; caseId: string; read: boolean };

/**
 * کلاینت فقط می‌تواند پرچم خوانده‌شدن یک اعلان موجود را عوض کند.
 * ساخت اعلان و تغییر متن/پرونده/زمان ممنوع است.
 */
export function applyNoticeRead(existing: NoticeShape, requestedRead: unknown): NoticeShape {
  if (typeof requestedRead !== "boolean") {
    throw new ApiError(400, "وضعیت خوانده‌شدن نامعتبر است.", "INVALID_NOTICE");
  }
  return { ...existing, read: requestedRead };
}

export function isConflictError(e: unknown): boolean {
  const any = e as { code?: number | string; message?: string; type?: string };
  if (any?.code === 409 || any?.code === "409") return true;
  const msg = String(any?.message || any?.type || e || "");
  return /already exists|document_already_exists|row_already_exists|conflict/i.test(msg);
}

/** فقط وقتی قفل اولیه مال این درخواست است و هنوز هیچ پروفایلی نیست. */
export function isInitialAdmin(claimed: boolean, existingProfiles: number): boolean {
  return claimed && existingProfiles === 0;
}

export type ClaimResult = "created" | "self" | "other";

/** همان قرارداد قفل یکتا، برای آزمون همزمانی بدون Appwrite. */
export function tryUniqueClaim(locks: Map<string, string>, id: string, owner: string): ClaimResult {
  const cur = locks.get(id);
  if (!cur) {
    locks.set(id, owner);
    return "created";
  }
  return cur === owner ? "self" : "other";
}

const FAILURES = {
  FORBIDDEN_ROLE: [403, "این عملیات برای نقش شما مجاز نیست."],
  CASE_NOT_FOUND: [404, "پرونده پیدا نشد."],
  CASE_NOT_ACTIONABLE: [400, "این پرونده در وضعیت فعلی قابل تغییر نیست."],
  REASON_REQUIRED: [400, "علت را وارد کنید."],
  INVALID_STEP: [400, "درخواست نامعتبر است."],
  INVALID_REQUEST: [400, "درخواست نامعتبر است."],
} as const;

/** خطای شناخته‌شده‌ی گردش کار با پیام ثابت و امن برای کاربر. */
export function fail(code: keyof typeof FAILURES): never {
  const [status, message] = FAILURES[code];
  throw new ApiError(status, message, code);
}

/** وزن‌ها باید عدد واقعی باشند و وزن پر از وزن خالی بیشتر باشد. */
export function assertWeights(tare: unknown, gross: unknown): void {
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (!ok(tare) || !ok(gross) || gross <= tare) {
    throw new ApiError(400, "وزن خالی و پر نامعتبر است؛ وزن پر باید بیشتر از وزن خالی باشد.", "INVALID_WEIGHT");
  }
}

/** فقط چهار مقدار بولی سیاست پذیرفته می‌شود و فیلدهای اضافه حذف می‌شوند. */
export function validatePolicy(value: unknown) {
  const rule = (r: any) => {
    if (typeof r?.accountant !== "boolean" || typeof r?.finance !== "boolean") {
      throw new ApiError(400, "سیاست نامعتبر است.", "INVALID_POLICY");
    }
    return { accountant: r.accountant as boolean, finance: r.finance as boolean };
  };
  const p = value as any;
  return { normal: rule(p?.normal), export: rule(p?.export) };
}

/** بیشتر از مهلت اجرای Function (۳۰ ثانیه)؛ قفلِ قدیمی‌تر از این حتماً رها شده است. */
export const LOCK_TTL_MS = 60_000;

export type LockStore = {
  create(rowId: string): Promise<unknown>;
  createdAt(rowId: string): Promise<number>;
  remove(rowId: string): Promise<unknown>;
};

/**
 * قفل نسخه را می‌گیرد. قفل رهاشده حذف نمی‌شود، بلکه ردیف یکتای بعدی ساخته می‌شود
 * تا از بین چند درخواست هم‌زمان فقط یکی برنده شود.
 */
export async function claimRevision(store: LockStore, caseId: string, rev: number, now = Date.now()): Promise<string> {
  const first = revisionRowId(caseId, rev);
  for (let attempt = 0; attempt < 50; attempt++) {
    const rowId = attempt ? `${first}_${attempt}` : first;
    try {
      await store.create(rowId);
      return rowId;
    } catch (e) {
      if (!isConflictError(e)) throw e;
      if (now - (await store.createdAt(rowId)) < LOCK_TTL_MS) throw conflict();
    }
  }
  throw conflict();
}

/**
 * آماده‌سازی و نوشتن پرونده زیر قفل نسخه.
 * اگر پیش از نوشتن خطا رخ دهد قفل فوراً آزاد می‌شود. اگر خودِ نوشتن خطا دهد
 * ممکن است در سرور انجام شده باشد، پس قفل تا پایان مهلت می‌ماند.
 */
export async function withRevisionLock<T>(
  store: LockStore,
  caseId: string,
  rev: number,
  steps: { currentRev(): Promise<number>; prepare(): Promise<T>; write(value: T): Promise<unknown> },
): Promise<T> {
  const rowId = await claimRevision(store, caseId, rev);
  let value: T;
  try {
    // بعد از گرفتن قفل دوباره بررسی می‌شود که نسخه جلو نرفته باشد
    if ((await steps.currentRev()) >= rev) throw conflict();
    value = await steps.prepare();
  } catch (e) {
    // خطای آزادسازی نباید خطای اصلی را بپوشاند؛ مهلت قفل پشتیبان است
    await store.remove(rowId).catch(() => {});
    throw e;
  }
  await steps.write(value);
  return value;
}
