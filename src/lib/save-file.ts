import { Capacitor } from "@capacitor/core";

/** ذخیره‌ی فایل: در اندروید لینک دانلود کار نمی‌کند، پس فایل ساخته و پنجره‌ی اشتراک باز می‌شود */
export async function saveFile(blob: Blob, name: string) {
  const safe = name.replace(/[\\/:*?"<>|]/g, "-");
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = safe;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    return;
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const { uri } = await Filesystem.writeFile({ path: safe, data, directory: Directory.Cache });
  // بستن پنجره‌ی اشتراک توسط کاربر خطا حساب نمی‌شود
  await Share.share({ title: safe, files: [uri] }).catch((e) => {
    if (!/cancel/i.test(String(e?.message))) throw e;
  });
}

export function reportSaveError(e: unknown) {
  console.error(e);
  window.alert("ذخیره‌ی فایل انجام نشد: " + (e instanceof Error ? e.message : String(e)));
}
