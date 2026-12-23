/** قانون مشترک فایل‌ها برای برنامه، Function و مخزن Appwrite. */
export const MAX_FILE_BYTES = 10_000_000;

export const FILE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

export const FILE_ACCEPT = Object.keys(FILE_EXTENSIONS).join(",");

/** پیام خطا برای فایل غیرمجاز؛ برای فایل مجاز null. */
export function fileProblem(type: string, size: number): string | null {
  if (!Object.hasOwn(FILE_EXTENSIONS, type)) return "فقط تصویر (PNG، JPEG، WebP، GIF) یا PDF مجاز است.";
  if (!(size > 0)) return "فایل خالی است.";
  if (size > MAX_FILE_BYTES) return "حجم فایل باید حداکثر ۱۰ مگابایت باشد.";
  return null;
}
