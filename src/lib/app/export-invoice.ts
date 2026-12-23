import { download } from "./use-doc-pages";
import { slotPos, type Quad } from "./placement";
import type { Mark } from "./model";

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("تصویر خوانده نشد"));
    img.src = src;
  });

async function canvasOf(src: string) {
  const img = await load(src);
  const k = Math.max(1, 1600 / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** امضا یا مهر هر نفر را همراه تاریخ در کادر خودش روی صفحه می‌کشد. */
async function drawMark(page: HTMLCanvasElement, m: Mark, quad: Quad) {
  const p = m.pos ?? slotPos(m.slot, quad, page.width, page.height);
  const w = p.w * page.width, h = p.h * page.height;
  const ctx = page.getContext("2d")!;
  ctx.save();
  ctx.translate(p.x * page.width, p.y * page.height);
  ctx.rotate((p.r * Math.PI) / 180);
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = (t: string, y: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px Vazirmatn, Tahoma, sans-serif`;
    ctx.fillText(t, 0, y, w * 0.94);
  };
  if (m.method === "sign" && m.dataUrl) {
    const url = URL.createObjectURL(await download(m.dataUrl));
    try {
      const img = await load(url);
      const k = Math.min(w / img.naturalWidth, (h * 0.76) / img.naturalHeight);
      const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(img, -iw / 2, -h / 2 + (h * 0.76 - ih) / 2, iw, ih);
    } finally {
      URL.revokeObjectURL(url);
    }
    text(m.at, h * 0.38, h * 0.16, "#10246b");
  } else {
    ctx.strokeStyle = "#9a3412";
    ctx.lineWidth = Math.max(2, h * 0.02);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ["تأیید شد", m.user, m.title, m.at].forEach((t, i) => text(t, h * (-0.33 + i * 0.22), h * 0.16, "#9a3412"));
  }
  ctx.restore();
}

const toBlob = (c: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("ساخت تصویر ناموفق بود"))), type, 0.92));

/** PDF ساده: هر صفحه یک تصویر JPEG، بدون کتابخانه‌ی اضافه. */
async function toPdf(pages: HTMLCanvasElement[]) {
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof x === "string" ? new TextEncoder().encode(x) : x;
    parts.push(bytes);
    size += bytes.length;
  };
  const obj = (id: number, dict: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets[id] = size;
    put(`${id} 0 obj\n${dict}\n`);
    if (stream) {
      put("stream\n");
      put(stream);
      put("\nendstream\n");
    }
    put("endobj\n");
  };
  put("%PDF-1.4\n");
  obj(1, "<</Type/Catalog/Pages 2 0 R>>");
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`);
  for (const [i, c] of pages.entries()) {
    const id = 3 + i * 3;
    const w = 842, h = Math.round((842 * c.height) / c.width);
    const jpg = new Uint8Array(await (await toBlob(c, "image/jpeg")).arrayBuffer());
    const draw = new TextEncoder().encode(`q ${w} 0 0 ${h} 0 0 cm /I Do Q`);
    obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${id + 2} 0 R>>>>/Contents ${id + 1} 0 R>>`);
    obj(id + 1, `<</Length ${draw.length}>>`, draw);
    obj(id + 2, `<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`, jpg);
  }
  const xref = size;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) put(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<</Size ${offsets.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}

/** خروجی حواله‌ی تأییدشده. امضاها روی صفحه‌ی آخر می‌نشینند، مثل نمایش داخل برنامه. */
export async function exportInvoice(pageUrls: string[], marks: Mark[], quad: Quad, format: "pdf" | "png") {
  await document.fonts.load("600 20px Vazirmatn", "تأیید");
  const pages = await Promise.all(pageUrls.map(canvasOf));
  const last = pages[pages.length - 1];
  for (const m of marks) await drawMark(last, m, quad);
  if (format === "pdf") return toPdf(pages);
  // PNG تک‌تصویر است: صفحه‌ها زیر هم
  const all = document.createElement("canvas");
  all.width = Math.max(...pages.map((p) => p.width));
  all.height = pages.reduce((sum, p) => sum + p.height, 0);
  let y = 0;
  for (const p of pages) {
    all.getContext("2d")!.drawImage(p, 0, y);
    y += p.height;
  }
  return toBlob(all, "image/png");
}
