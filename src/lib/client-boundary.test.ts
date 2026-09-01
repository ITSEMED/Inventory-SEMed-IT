import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * กันบั๊กที่ทำให้หน้า /loans/[loanNo] พังทั้งหน้า (error digest ref: 3386946043)
 *
 * React ห้าม Server Component "dot เข้าไป" ในค่าที่ export มาจากโมดูล "use client"
 * ค่านั้นจะไม่ใช่อ็อบเจ็กต์จริงแต่เป็น client reference — อ่าน property เมื่อไหร่ throw เมื่อนั้น
 * ("Cannot access X.Y on the server. You cannot dot into a client module from a server component.")
 *
 * ที่แย่คือ TypeScript มองไม่เห็นเลย ชนิดถูกหมด แต่พังตอน runtime เฉพาะหน้าที่ถูกเปิดจริง
 * เทสต์นี้จึงสแกนโครงสร้างไฟล์แทน
 *
 * แบบอย่างที่ถูก: ค่าคงที่ที่ใช้ทั้งสองฝั่งต้องอยู่ใน src/lib/ (เช่น repair-status.ts)
 * แล้วให้ทั้ง client และ server import จากที่นั่น
 */

const norm = (p: string) => p.split(path.sep).join("/");
const firstLine = (f: string) => { try { return fs.readFileSync(f, "utf8").split("\n")[0]; } catch { return ""; } };
const isClient = (f: string) => firstLine(f).includes("use client");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.tsx?$/.test(p) ? [norm(p)] : [];
  });
}

function findViolations(): string[] {
  const files = walk("src");
  const clientMods = new Set(files.filter(isClient));
  const resolveSpec = (fromFile: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromFile), spec);
    else return null;
    for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) {
      if (clientMods.has(base + ext)) return base + ext;
    }
    return null;
  };

  const out: string[] = [];
  for (const f of files) {
    if (isClient(f)) continue; // สนใจเฉพาะฝั่ง server
    const src = fs.readFileSync(f, "utf8");
    const re = /import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const target = resolveSpec(f, m[2]);
      if (!target) continue;
      const names = m[1].split(",").map((s) => s.trim())
        .filter((s) => s && !s.startsWith("type "))
        .map((s) => s.split(/\s+as\s+/).pop()!.trim());
      const after = src.slice(m.index + m[0].length);
      for (const n of names) {
        if (!n) continue;
        // ข้ามคอมโพเนนต์ PascalCase — ส่งข้ามเส้นเป็น element ได้ปกติ (ที่ห้ามคือ dot เข้าไป)
        if (/^[A-Z][a-zA-Z0-9]*$/.test(n) && !/^[A-Z0-9_]+$/.test(n)) continue;
        const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp("\\b" + esc + "\\s*[\\[.]").test(after)) {
          out.push(`${f} → dot เข้า '${n}' ที่ import จาก client module ${target}`);
        }
      }
    }
  }
  return out;
}

/**
 * โมดูลทุกตัวที่ไฟล์ "use client" ไปถึงได้ ต้องไม่ import โมดูลของ Node
 *
 * บั๊กจริง: ack-key.ts ใช้ `node:crypto` แล้ว ack-dialog.tsx ("use client") import เข้าไป
 * → `npm run build` ล้มด้วย UnhandledSchemeError ส่วน `tsc` ผ่านฉลุย (มองไม่เห็นเรื่อง bundler)
 * ทางแก้: แยกส่วนที่ใช้ Node ออกเป็นไฟล์ต่างหาก (ดู alerts/ack-hash.ts)
 */
function findNodeImportsReachableFromClient(): string[] {
  const files = walk("src");
  const byPath = new Set(files);
  /**
   * หยุดเดินที่ขอบฝั่งเซิร์ฟเวอร์ — client component import server action ได้ตามปกติ
   * โค้ดข้างในนั้นไม่ได้ถูก bundle ไปฝั่ง client จึงใช้โมดูลของ Node ได้
   */
  const isServerBoundary = (f: string) => {
    const src = fs.readFileSync(f, "utf8");
    return /^\s*["']use server["']/.test(src) || /import\s+["']server-only["']/.test(src);
  };
  const resolveAny = (fromFile: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromFile), spec);
    else return null;
    for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) {
      if (byPath.has(base + ext)) return base + ext;
    }
    return null;
  };
  const importsOf = (f: string): string[] => {
    // "import type { ... } from ..." ทั้งประโยคถูกคอมไพเลอร์ (SWC/tsc) ลบทิ้งหมดตอน build จริง
    // ไม่มีทางหลุดเข้า bundle ฝั่ง client ได้ ต่างจาก named import ปนกันแบบ `import { type X, y }`
    // ที่ยังมี `y` เป็นค่าจริงเหลืออยู่ — ตัดเฉพาะรูปแบบ "ทั้งประโยคเป็น type" ออกก่อนสแกน
    const src = fs.readFileSync(f, "utf8")
      .replace(/import\s+type\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?/g, "");
    const out: string[] = [];
    const re = /from\s*["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) out.push(m[1]);
    return out;
  };

  const seen = new Set<string>();
  const bad: string[] = [];
  const visit = (f: string, from: string) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const spec of importsOf(f)) {
      // "server-only" เป็นยามอยู่แล้ว ถ้าโมดูลนั้นหลุดเข้า client จะพังชัดเจนของมันเอง
      if (spec.startsWith("node:")) { bad.push(`${f} import ${spec} (ไปถึงจาก ${from})`); continue; }
      const t = resolveAny(f, spec);
      if (t && !/\.test\.tsx?$/.test(t) && !isServerBoundary(t)) visit(t, from);
    }
  };
  for (const f of files) {
    if (!isClient(f) || /\.test\.tsx?$/.test(f)) continue;
    seen.clear();
    seen.add(f);
    for (const spec of importsOf(f)) {
      if (spec.startsWith("node:")) { bad.push(`${f} import ${spec} โดยตรง`); continue; }
      const t = resolveAny(f, spec);
      if (t && !/\.test\.tsx?$/.test(t) && !isServerBoundary(t)) visit(t, f);
    }
  }
  return [...new Set(bad)];
}

test("โมดูลที่ฝั่ง client ไปถึงได้ ต้องไม่ import โมดูลของ Node (bundler พัง แต่ tsc มองไม่เห็น)", () => {
  const bad = findNodeImportsReachableFromClient();
  assert.deepEqual(bad, [], "แยกส่วนที่ใช้ Node ออกเป็นไฟล์ต่างหาก:\n  " + bad.join("\n  "));
});

test("ไม่มี server component ที่ dot เข้าไปในค่าจากโมดูล use client", () => {
  const violations = findViolations();
  assert.deepEqual(
    violations,
    [],
    "พบการข้ามเส้น client/server — ย้ายค่าคงที่ไป src/lib/ แล้ว import จากที่นั่นทั้งสองฝั่ง:\n  " +
      violations.join("\n  ")
  );
});
