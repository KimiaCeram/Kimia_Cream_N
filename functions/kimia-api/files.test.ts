import assert from "node:assert/strict";
import { test } from "node:test";
import { assertStoredFile, type FileInfo } from "./files";
import { MAX_FILE_BYTES } from "../../src/lib/app/files";

const check = (mimeType: string, sizeOriginal: number, ref = "awfile:abc123") =>
  assertStoredFile(ref, async (): Promise<FileInfo> => ({ mimeType, sizeOriginal }));
const invalid = (e: any) => e.code === "INVALID_FILE";

test("images and PDF up to the limit are accepted", async () => {
  await check("application/pdf", MAX_FILE_BYTES);
  await check("image/jpeg", 1);
});

test("wrong type, empty or oversized files are rejected", async () => {
  await assert.rejects(check("text/html", 10), invalid);
  await assert.rejects(check("image/svg+xml", 10), invalid);
  await assert.rejects(check("image/png", 0), invalid);
  await assert.rejects(check("image/png", MAX_FILE_BYTES + 1), invalid);
});

test("external links, inline data and missing files are rejected", async () => {
  for (const ref of ["https://example.com/a.pdf", "data:image/png;base64,AAAA", "awfile:../x", ""]) {
    await assert.rejects(check("image/png", 1, ref), invalid);
  }
  await assert.rejects(assertStoredFile("awfile:gone", async () => { throw { code: 404 }; }), invalid);
});
