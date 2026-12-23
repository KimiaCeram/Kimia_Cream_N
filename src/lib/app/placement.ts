import type { Slot } from "./model";

export type Pt = { x: number; y: number };
/** گوشه‌های برگه: بالا-چپ، بالا-راست، پایین-راست، پایین-چپ (نسبت ۰ تا ۱ از تصویر) */
export type Quad = [Pt, Pt, Pt, Pt];
/** مرکز و اندازه‌ی مهر، نسبت به تصویر؛ r زاویه به درجه */
export type Pos = { x: number; y: number; w: number; h: number; r: number };

/** جای هر امضا در فرم «حواله فروش» کیمیا سرام، نسبت به خود برگه */
const FORM: Record<Slot, [number, number]> = {
  ceo: [0.178, 0.912],
  finance: [0.361, 0.912],
  accountant: [0.541, 0.912],
  salesMgr: [0.722, 0.912],
  sales: [0.891, 0.912],
};

export const FULL_PAGE: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

export function toQuad(p: Pt[]): Quad {
  const pick = (f: (a: Pt) => number) => p.reduce((best, a) => (f(a) < f(best) ? a : best));
  return [pick((a) => a.x + a.y), pick((a) => a.y - a.x), pick((a) => -a.x - a.y), pick((a) => a.x - a.y)];
}

export function slotPos(slot: Slot, q: Quad, imgW: number, imgH: number): Pos {
  const [u, v] = FORM[slot];
  const mix = (a: Pt, b: Pt, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const c = mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v);
  const dx = (q[2].x - q[3].x) * imgW;
  const dy = (q[2].y - q[3].y) * imgH;
  const paperW = Math.hypot(dx, dy);
  const paperH = Math.hypot((q[3].x - q[0].x) * imgW, (q[3].y - q[0].y) * imgH);
  return { x: c.x, y: c.y, w: (0.17 * paperW) / imgW, h: (0.135 * paperH) / imgH, r: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** برگه = بزرگ‌ترین ناحیه‌ی روشن و کم‌رنگ تصویر */
export function detectPaper(d: Uint8ClampedArray, w: number, h: number): Quad {
  const light = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    light[i] = (r + g + b) / 3 > 135 && Math.max(r, g, b) - Math.min(r, g, b) < 60 ? 1 : 0;
  }
  let best: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!light[s]) continue;
    light[s] = 0;
    const comp = [s];
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k], x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (n >= 0 && n < w * h && light[n]) {
          light[n] = 0;
          comp.push(n);
        }
      }
    }
    if (comp.length > best.length) best = comp;
  }
  if (best.length < w * h * 0.2) return FULL_PAGE;
  return toQuad(best.map((i) => ({ x: (i % w) / w, y: Math.floor(i / w) / h })));
}
