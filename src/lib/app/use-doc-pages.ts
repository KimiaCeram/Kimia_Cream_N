import { useEffect, useState } from "react";

/** صفحه‌های حواله به صورت تصویر؛ هم برای عکس و هم برای PDF */
export type DocPages = { status: "loading" | "ready" | "failed"; pages: string[]; pdf: boolean };

export async function download(url: string) {
  const headers: Record<string, string> = {};
  // Appwrite وقتی کوکی شخص ثالث بسته است، نشست را اینجا نگه می‌دارد
  const fallback = url.startsWith("http") ? localStorage.getItem("cookieFallback") : null;
  if (fallback) headers["X-Fallback-Cookies"] = fallback;
  const res = await fetch(url, url.startsWith("http") ? { credentials: "include", headers, cache: "no-store" } : undefined);
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

async function renderPdf(blob: Blob) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1600 / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
    pages.push(canvas.toDataURL("image/jpeg", 0.9));
  }
  await task.destroy();
  return pages;
}

export function useDocPages(url: string, name: string): DocPages {
  const [state, setState] = useState<DocPages & { url: string }>({ url: "", status: "loading", pages: [], pdf: false });
  useEffect(() => {
    let live = true;
    let objectUrl = "";
    const named = url.startsWith("data:application/pdf") || /\.pdf$/i.test(name);
    (async () => {
      let pdf = named;
      try {
        const blob = await download(url);
        pdf = named || blob.type === "application/pdf";
        const pages = pdf ? await renderPdf(blob) : [(objectUrl = URL.createObjectURL(blob))];
        if (live) setState({ url, status: "ready", pages, pdf });
      } catch (e) {
        console.error(e);
        if (live) setState({ url, status: "failed", pages: [url], pdf });
      }
    })();
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, name]);
  return state.url === url ? state : { status: "loading", pages: [], pdf: false };
}
