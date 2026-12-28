// یک بار اجرا شود:  APPWRITE_API_KEY=... npm run appwrite:setup
import { execSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { Client, TablesDB, Storage, Functions, Users, Query } from "node-appwrite";
import { InputFile } from "node-appwrite/file";

const key = process.env.APPWRITE_API_KEY;
if (!key) throw new Error("APPWRITE_API_KEY را تنظیم کنید");
const client = new Client()
  .setEndpoint(process.env.VITE_APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1")
  .setProject(process.env.VITE_APPWRITE_PROJECT_ID || "6b283ad1000dc0b1b1e2")
  .setKey(key);
const db = new TablesDB(client), storage = new Storage(client), fns = new Functions(client), users = new Users(client);
const databaseId = process.env.VITE_APPWRITE_DATABASE_ID || "6b283d7b00357f7f70d8";
const read = ['read("label:kimia")'];

// ۱) ساخت و انتشار Function (پیش از بستن مجوزها)
execSync("npx vite build --config vite.config.function.ts", { stdio: "inherit" });
copyFileSync("functions/kimia-api/package.json", "functions/kimia-api/dist/package.json");
execSync("tar -czf ../code.tar.gz .", { cwd: "functions/kimia-api/dist" });
const config = {
  functionId: "kimia-api", name: "kimia-api", runtime: "node-22", execute: ["users"], timeout: 30,
  entrypoint: "main.js", commands: "npm install",
  scopes: ["users.read", "users.write", "rows.read", "rows.write", "files.read", "files.write"],
};
try { await fns.get({ functionId: "kimia-api" }); await fns.update(config); }
catch (e) { if (e.code !== 404) throw e; await fns.create(config); }
await fns.createVariable({ functionId: "kimia-api", key: "DATABASE_ID", value: databaseId }).catch((e) => { if (e.code !== 409) throw e; });
let dep = await fns.createDeployment({ functionId: "kimia-api", code: InputFile.fromPath("functions/kimia-api/code.tar.gz", "code.tar.gz"), activate: true, entrypoint: "main.js", commands: "npm install" });
while (!["ready", "failed"].includes(dep.status)) {
  await new Promise((r) => setTimeout(r, 4000));
  dep = await fns.getDeployment({ functionId: "kimia-api", deploymentId: dep.$id });
}
if (dep.status !== "ready") throw new Error("انتشار Function ناموفق بود؛ لاگ را در کنسول Appwrite ببینید");

// ۲) برچسب و مجوز ردیف برای کاربران موجود
const { rows } = await db.listRows({ databaseId, tableId: "profiles", queries: [Query.limit(5000)] });
for (const p of rows) {
  await db.updateRow({ databaseId, tableId: "profiles", rowId: p.$id, permissions: [`read("user:${p.$id}")`, ...read] });
  // کاربری که رمز موقت دارد تا تغییر آن همان‌طور می‌ماند
  const pending = (await users.get({ userId: p.$id })).labels.includes("mustchange");
  await users.updateLabels({ userId: p.$id, labels: pending ? ["mustchange"] : p.active ? ["kimia"] : [] });
  console.log(p.username, p.role, p.active ? "فعال" : "غیرفعال");
}

// ۳) کاربران فقط حق خواندن دارند؛ مجوزهای قدیمی ردیف‌ها هم نادیده گرفته می‌شوند
for (const tableId of ["profiles", "6b295a5a001cb806678b", "6b295ae60020c4f95053", "6b295b5700261339ba19"]) {
  const t = await db.getTable({ databaseId, tableId });
  const own = tableId === "profiles";
  await db.updateTable({ databaseId, tableId, name: t.name, permissions: own ? [] : read, rowSecurity: own, enabled: t.enabled });
}
// گفتگوی کاربران: هر پیام فقط برای فرستنده و گیرنده (یا گروه) خواندنی است
const ignore = (e) => { if (e.code !== 409) throw e; };
await db.createTable({ databaseId, tableId: "chats", name: "chats", permissions: [], rowSecurity: true }).catch(ignore);
for (const [key, size] of [["sender", 64], ["recipient", 64], ["text", 2000]]) {
  await db.createStringColumn({ databaseId, tableId: "chats", key, size, required: true }).catch(ignore);
}
const b = await storage.getBucket({ bucketId: "case-files" });
await storage.updateBucket({
  bucketId: b.$id, name: b.name, permissions: ['create("label:kimia")', ...read], fileSecurity: false, enabled: b.enabled,
  maximumFileSize: 10_000_000, allowedFileExtensions: ["png", "jpg", "jpeg", "webp", "gif", "pdf"], compression: b.compression,
  encryption: b.encryption, antivirus: b.antivirus,
});
console.log("تمام شد. نقش کاربران بالا را بررسی کنید.");
