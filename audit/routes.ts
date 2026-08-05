/**
 * หารายชื่อ route จริงจาก src/app โดยอ่านโฟลเดอร์เอง — ไม่ hardcode รายชื่อหน้า เพราะเพิ่มหน้าใหม่บ่อย
 * (110+ หน้าตอนเขียนสคริปต์นี้) ถ้า hardcode ไว้จะตกหล่นทุกครั้งที่มีหน้าใหม่โดยไม่มีอะไรเตือน
 */
import fs from "node:fs";
import path from "node:path";

export type DiscoveredRoute = {
  urlPath: string;
  filePath: string;
  dynamic: boolean; // มี [param] อยู่ในเส้นทาง — sweep เดินเองไม่ได้ ต้องมี seed id ถึงจะเข้าได้จริง
};

function walk(dir: string, out: string[]) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name === "page.tsx") out.push(p);
  }
}

/** แปลง path ไฟล์ (เช่น src/app/(main)/assets/item/[assetId]/page.tsx) เป็น URL path จริง */
function toUrlPath(appDir: string, filePath: string): string {
  const rel = path.relative(appDir, path.dirname(filePath)).split(path.sep).join("/");
  if (rel === "" || rel === ".") return "/";
  const segments = rel.split("/").filter((s) => !/^\(.*\)$/.test(s)); // ตัด route group เช่น (main)
  return "/" + segments.join("/");
}

export function discoverRoutes(appDir = path.join(process.cwd(), "src", "app")): DiscoveredRoute[] {
  const files: string[] = [];
  walk(appDir, files);
  return files
    .map((filePath) => {
      const urlPath = toUrlPath(appDir, filePath);
      return { urlPath, filePath: path.relative(process.cwd(), filePath), dynamic: /\[/.test(urlPath) };
    })
    .sort((a, b) => a.urlPath.localeCompare(b.urlPath));
}
