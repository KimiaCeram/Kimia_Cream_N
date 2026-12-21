/**
 * پارسر خروجی باسکول — ASCII و فریم‌های باینری/کنترلی رایج
 *
 * پوشش:
 * - Avery / Toledo continuous: ST,GS,+00679.4kg
 * - STX … ETX (وزن ASCII داخل فریم)
 * - پروتکل نمایشگر چینی رایج: STX + SWA + SWB + SWC + 6digit + 6digit + CR + CKS
 * - SysTec-like: S[ D]     10.98 t
 * - عدد ساده با/بدون kg
 */

export type ParseResult = {
  weight: number;
  /** اگر از وضعیت دستگاه مشخص باشد؛ وگرنه undefined */
  stable?: boolean;
  unit?: "kg" | "t" | "lb" | "g";
  /** شرح کوتاه برای دیباگ */
  via: string;
};

const STX = 0x02;
const ETX = 0x03;
const CR = 0x0d;
const LF = 0x0a;

function toNum(s: string): number | null {
  const n = Number(String(s).replace(",", ".").replace(/\s+/g, ""));
  if (!Number.isFinite(n) || n < 0 || n >= 1_000_000) return null;
  return Math.round(n * 1000) / 1000;
}

function applyUnit(n: number, unit?: ParseResult["unit"]): number {
  if (unit === "t") return n * 1000;
  if (unit === "g") return n / 1000;
  // lb عمداً تبدیل نمی‌شود مگر درخواست صریح
  return n;
}

/** پروتکل رایج اندیکاتور چینی (continuous / scoreboard) */
function parseChineseFrame(bytes: Uint8Array): ParseResult | null {
  // STX SWA SWB SWC XXXXXX YYYYYY CR CKS  → حداقل 12 بایت
  for (let i = 0; i < bytes.length - 11; i++) {
    if (bytes[i] !== STX) continue;
    // پیدا کردن CR بعد از STX
    let cr = -1;
    for (let j = i + 4; j < Math.min(i + 30, bytes.length); j++) {
      if (bytes[j] === CR) {
        cr = j;
        break;
      }
    }
    if (cr < 0) continue;
    const swA = bytes[i + 1];
    const swB = bytes[i + 2];
    // const swC = bytes[i + 3];
    const payload = bytes.slice(i + 4, cr); // معمولاً ۱۲ رقم: ۶ وزن + ۶ تار
    if (payload.length < 6) continue;

    // رقم‌های ASCII
    let digits = "";
    for (const b of payload) {
      if (b >= 0x30 && b <= 0x39) digits += String.fromCharCode(b);
      else if (b === 0x20 || b === 0x2e) digits += String.fromCharCode(b);
    }
    // ۶ رقم اول = وزن ناخالص/نمایش (بسته به مدل)
    const raw6 = digits.replace(/\s/g, "").slice(0, 6);
    if (!/^\d{4,6}$/.test(raw6)) continue;

    // محل اعشار از بیت‌های SWA (بیت‌های ۰–۲)
    const dpCode = swA & 0b111;
    const dpMap: Record<number, number> = {
      0b000: 1, // XXXXXX0 → /10 گاهی؛ رایج‌تر:
      0b001: 0, // XXXXXX
      0b010: 0,
      0b011: 1, // XXXXX.X
      0b100: 2, // XXXX.XX
      0b101: 3, // XXX.XXX
      0b110: 0,
      0b111: 0,
    };
    // نگاشت رایج‌تر در مستندات چینی:
    // 001 → XXXXXX0 (/10), 010 → XXXXXX, 011 → XXXXX.X, 100 → XXXX.XX, 101 → XXX.XXX
    const dpAlt: Record<number, number> = {
      0b001: 1,
      0b010: 0,
      0b011: 1,
      0b100: 2,
      0b101: 3,
      0b000: 0,
      0b110: 0,
      0b111: 0,
    };
    const decimals = dpAlt[dpCode] ?? dpMap[dpCode] ?? 0;
    let value = Number(raw6);
    if (!Number.isFinite(value)) continue;
    if (decimals > 0) value = value / Math.pow(10, decimals);

    // SWB: bit1 = negative, bit3 = dynamic (unstable), bit2 = overload
    const negative = ((swB >> 1) & 1) === 1;
    const overload = ((swB >> 2) & 1) === 1;
    const dynamic = ((swB >> 3) & 1) === 1;
    if (overload) continue;
    if (negative) value = Math.abs(value); // وزن باسکول منفی را صفر در نظر نمی‌گیریم؛ abs

    // واحد: bit4 SWB → 1=kg 0=lb (در بسیاری مدل‌ها)
    const unit: ParseResult["unit"] = ((swB >> 4) & 1) === 1 ? "kg" : "kg";

    return {
      weight: applyUnit(value, unit),
      stable: !dynamic,
      unit,
      via: "chinese-stx",
    };
  }
  return null;
}

/** فریم STX … ETX با وزن ASCII داخل */
function parseStxEtx(bytes: Uint8Array): ParseResult | null {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== STX) continue;
    let end = -1;
    for (let j = i + 1; j < bytes.length; j++) {
      if (bytes[j] === ETX) {
        end = j;
        break;
      }
      // فریم خیلی بلند = اشتباه
      if (j - i > 64) break;
    }
    if (end < 0) continue;
    let text = "";
    for (let k = i + 1; k < end; k++) {
      const b = bytes[k];
      if (b >= 0x20 && b < 0x7f) text += String.fromCharCode(b);
    }
    const ascii = parseAsciiLine(text);
    if (ascii) return { ...ascii, via: "stx-etx" };
  }
  return null;
}

function parseAsciiLine(line: string): ParseResult | null {
  const s = line.trim();
  if (!s) return null;

  // PT200 داخل STX/ETX: "      30G" یا "      30G    kg"
  let m = s.match(/^\s*([+-]?[\d.,]+)\s*G(?:\s*(kg|lb))?\s*$/i);
  if (m) {
    const n = toNum(m[1]);
    if (n != null) return { weight: applyUnit(n, (m[2] || "kg").toLowerCase() as ParseResult["unit"]), via: "pt200" };
  }

  // Avery / Toledo: ST,GS,+00679.4kg  |  US,NT,- 002485LB
  m = s.match(/^(ST|US)\s*,\s*(GS|NT|TR|GR)\s*,\s*([+-]?)\s*([\d.,]+)\s*(kg|KG|lb|LB|t)?/i);
  if (m) {
    const n = toNum(m[4]);
    if (n == null) return null;
    const unit = (m[5] || "kg").toLowerCase() as ParseResult["unit"];
    const sign = m[3] === "-" ? -1 : 1;
    return {
      weight: applyUnit(Math.abs(n) * (sign < 0 ? 1 : 1), unit === "lb" ? "lb" : unit),
      stable: m[1].toUpperCase() === "ST",
      unit: unit === "lb" ? "lb" : unit === "t" ? "t" : "kg",
      via: "avery",
    };
  }

  // SysTec: S[ D]     10.98 t
  m = s.match(/^S([ D])\s*([+-]?[\d.,]+)\s*(kg|t|lb|g)?/i);
  if (m) {
    const n = toNum(m[2]);
    if (n == null) return null;
    const unit = (m[3] || "kg").toLowerCase() as ParseResult["unit"];
    return {
      weight: applyUnit(n, unit),
      stable: m[1] === " ",
      unit,
      via: "systec",
    };
  }

  // = 1234.5 kg  یا  w:1234.5
  m = s.match(/[=:]\s*([+-]?[\d.,]+)\s*(kg|KG|t|lb)?/);
  if (m) {
    const n = toNum(m[1]);
    if (n == null) return null;
    const unit = (m[2] || "kg").toLowerCase() as ParseResult["unit"];
    return { weight: applyUnit(n, unit), via: "eq" };
  }

  // عدد + واحد
  m = s.match(/([+-]?[\d.,]+)\s*(kg|KG)\b/);
  if (m) {
    const n = toNum(m[1]);
    if (n == null) return null;
    return { weight: n, unit: "kg", via: "kg-suffix" };
  }

  // فقط عدد
  m = s.match(/^([+-]?[\d.,]+)$/);
  if (m) {
    const n = toNum(m[1]);
    if (n == null) return null;
    return { weight: n, via: "plain" };
  }

  return null;
}

function parseAsciiBuffer(text: string): ParseResult | null {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  // از آخر به اول: آخرین وزن معتبر
  for (let i = lines.length - 1; i >= 0; i--) {
    const r = parseAsciiLine(lines[i]);
    if (r) return r;
  }
  // کل بافر یک خط
  return parseAsciiLine(text.replace(/\n/g, " ").trim());
}

/**
 * ورودی: بافر بایت خام سریال (نه لزوماً متن UTF-8)
 * خروجی: آخرین وزن قابل‌اعتماد یا null
 */
export function parseWeightBytes(buf: Uint8Array): ParseResult | null {
  if (!buf.length) return null;

  // ۱) فریم چینی باینری/نیمه‌باینری
  const ch = parseChineseFrame(buf);
  if (ch) return ch;

  // ۲) STX…ETX
  const framed = parseStxEtx(buf);
  if (framed) return framed;

  // ۳) ASCII (با جایگزینی بایت‌های غیرقابل‌چاپ)
  let text = "";
  for (const b of buf) {
    if (b === STX || b === ETX) text += "\n";
    else if (b === CR || b === LF) text += "\n";
    else if (b >= 0x20 && b < 0x7f) text += String.fromCharCode(b);
    else if (b === 0) text += " ";
  }
  return parseAsciiBuffer(text);
}

/** سازگاری با API قبلی (رشته) */
export function parseWeight(chunk: string): number | null {
  if (!chunk) return null;
  const bytes = new Uint8Array(chunk.length);
  for (let i = 0; i < chunk.length; i++) bytes[i] = chunk.charCodeAt(i) & 0xff;
  const r = parseWeightBytes(bytes);
  return r ? r.weight : null;
}

/** ساخت بافر نمونه برای تست */
export function encodeChineseSample(weightKg: number, stable = true): Uint8Array {
  const decimals = 1;
  const raw = Math.round(weightKg * 10).toString().padStart(6, "0").slice(-6);
  const tare = "000000";
  const swA = 0b00100000 | 0b011; // flag + XXXXX.X
  let swB = 0b00100000; // bit5=1 constant, bit4=1 kg
  if (!stable) swB |= 1 << 3;
  const swC = 0x20;
  const body = [STX, swA, swB, swC, ...raw.split("").map((c) => c.charCodeAt(0)), ...tare.split("").map((c) => c.charCodeAt(0)), CR];
  let sum = 0;
  for (const b of body) sum = (sum + b) & 0xff;
  const cks = (~sum + 1) & 0xff;
  return Uint8Array.from([...body, cks]);
}
