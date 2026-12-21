// آماده‌سازی پوشه desktop قبل از بیلد Electron: نسخه، آدرس ریپو، کپی خروجی وب و آیکون
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const version = process.env.APP_VERSION;
const repo = process.env.GITHUB_REPOSITORY; // owner/name
const p = JSON.parse(readFileSync("desktop/package.json", "utf8"));
if (version) p.version = version;
if (repo) p.repository = { type: "git", url: `https://github.com/${repo}.git` };
writeFileSync("desktop/package.json", JSON.stringify(p, null, 2));

rmSync("desktop/web", { recursive: true, force: true });
cpSync("dist-web", "desktop/web", { recursive: true });
cpSync("resources/icon.png", "desktop/icon.png");
console.log("desktop prepared:", p.version, repo ?? "(no repo)");
