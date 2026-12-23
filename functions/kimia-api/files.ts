import { fileProblem } from "../../src/lib/app/files";
import { ApiError } from "./security";

export type FileInfo = { mimeType: string; sizeOriginal: number };

const bad = (message: string) => new ApiError(400, message, "INVALID_FILE");

/**
 * فایل تازه‌ی پرونده باید در مخزن باشد و نوع و حجمش مجاز باشد.
 * نوع و حجم از خود Appwrite خوانده می‌شود، نه از ادعای کلاینت.
 */
export async function assertStoredFile(ref: unknown, getFile: (fileId: string) => Promise<FileInfo>): Promise<void> {
  const id = typeof ref === "string" ? /^awfile:([A-Za-z0-9][A-Za-z0-9._-]{0,35})$/.exec(ref)?.[1] : undefined;
  if (!id) throw bad("فایل پیوست نامعتبر است.");
  const info = await getFile(id).catch((e) => {
    if (e?.code === 404) throw bad("فایل در سرور پیدا نشد.");
    throw e;
  });
  const problem = fileProblem(info.mimeType, info.sizeOriginal);
  if (problem) throw bad(problem);
}
