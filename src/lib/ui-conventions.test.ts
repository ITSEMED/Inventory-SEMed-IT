import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * กฎ UI ที่ตรวจด้วยสายตาไม่ไหวแล้ว — สแกนไฟล์แทน
 *
 * ทั้งสามข้อเป็นกฎที่เขียนไว้ใน DESIGN.md และเคยถูกละเมิดมาแล้วจริง
 * เทสต์นี้จับตอน `npm test` ไม่ต้องรอให้เจอตอนใช้งาน
 */

const norm = (p: string) => p.split(path.sep).join("/");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.tsx?$/.test(p) ? [norm(p)] : [];
  });
}

const FILES = walk("src").filter((f) => !/\.test\.tsx?$/.test(f));
const read = (f: string) => fs.readFileSync(f, "utf8");
/** ตัดคอมเมนต์ออกก่อนตรวจ — กฎที่เขียนอธิบายไว้ในคอมเมนต์ไม่ใช่การละเมิด */
const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("ห้ามใช้ window.confirm / alert / prompt — ใช้ useConfirm() หรือ <ConfirmDialog> (DESIGN.md §11)", () => {
  const bad = FILES.filter((f) => /\bwindow\.(confirm|alert|prompt)\s*\(/.test(code(f)));
  assert.deepEqual(bad, [], "กล่องของเบราว์เซอร์ไม่เข้าธีม บล็อกเธรด และผู้ใช้ปิดถาวรได้:\n  " + bad.join("\n  "));
});

test("กราฟห้ามฮาร์ดโค้ดสี hex — ต้องมาจาก src/lib/chart-palette.ts (บั๊กสีโหมดสว่างค้างในโหมดมืด)", () => {
  const charts = FILES.filter((f) => /charts?\.tsx$/.test(f) && !/chart-palette/.test(f));
  const bad: string[] = [];
  for (const f of charts) {
    const src = code(f);
    // category-chart ใช้ ramp 15 สีแบบ categorical ซึ่งเป็นกลางต่อธีมอยู่แล้ว — ยกเว้นโดยตั้งใจ
    if (/category-chart/.test(f)) continue;
    if (/(fill|stroke)\s*=\s*["']#[0-9a-fA-F]{3,8}["']/.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, [], "ใช้ CHART_COLOR / CHART_SERIES / CHART_STATUS_COLOR แทน:\n  " + bad.join("\n  "));
});

test("ปุ่มที่มีแต่ไอคอนลบต้องมี aria-label เจาะจง (DESIGN.md §6)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = read(f);
    // หา <button …>…<Trash2 …/>…</button> ที่ไม่มีข้อความและไม่มี aria-label
    const re = /<button\b([^>]*)>([\s\S]{0,400}?)<\/button>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const attrs = m[1];
      const body = m[2];
      if (!/<Trash2\b/.test(body)) continue;
      if (/aria-label/.test(attrs)) continue;
      // มีข้อความไทย/อังกฤษอยู่ในปุ่มด้วย = ไม่ใช่ปุ่มไอคอนล้วน
      // ต้องนับข้อความที่อยู่ใน JSX expression ด้วย เช่น {loading ? "กำลังลบ…" : "ลบคลิป"}
      const text = body.replace(/<[^>]*>/g, "");
      if (/[฀-๿a-zA-Z]/.test(text)) continue;
      bad.push(`${f} (บรรทัด ${src.slice(0, m.index).split("\n").length})`);
    }
  }
  assert.deepEqual(bad, [], "ปุ่มไอคอนต้องบอกว่าจะลบอะไร เช่น `ลบรายการชำรุด ${assetId}`:\n  " + bad.join("\n  "));
});
