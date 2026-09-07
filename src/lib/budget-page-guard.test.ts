import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * เทสต์กันบั๊กย้อนกลับ (regression guard) — ไม่ใช่เทสต์พฤติกรรม
 *
 * 🐛 บั๊กที่เทสต์นี้เกิดมาเพื่อกัน (พบตอน audit โมดูลงบประมาณ 2569-09-07, wayfinder ticket #9):
 * ทุกหน้า `/budget/**` ไม่มี guard ระดับ page เลยสักหน้า — บัญชีที่ถูกปิดใช้งาน (isActive=false)
 * แต่ session ยังไม่หมดอายุ เปิดหน้าได้แล้วอ่านยอดเงิน/ผู้ขาย/เลขที่เอกสารทั้งองค์กรได้ทันที
 * (ปุ่มกดไม่ได้เพราะ action มี guard แต่ "อ่าน" ได้หมด) `src/proxy.ts` ตรวจแค่ JWT ของ Supabase valid
 * ไม่เคยตรวจ role/isActive — page.tsx ทุกหน้าจึงต้องมี guard ของตัวเองเสมอ (defense-in-depth)
 *
 * เทสต์นี้อ่านซอร์สตรง ๆ (แพทเทิร์นเดียวกับ budget-project-ownership.test.ts) เพราะไฟล์เทสต์ชุดนี้
 * (node:test แบบ pure ไม่มี DB/Next request context) เรียก page.tsx จริงไม่ได้
 */

const BUDGET_PAGE_FILES = [
  "src/app/(main)/budget/page.tsx",
  "src/app/(main)/budget/expenses/page.tsx",
  "src/app/(main)/budget/planning/page.tsx",
  "src/app/(main)/budget/reports/page.tsx",
  "src/app/(main)/budget/compare/page.tsx",
  "src/app/(main)/budget/projects/page.tsx",
  "src/app/(main)/budget/projects/[id]/page.tsx",
  "src/app/(main)/budget/projects/gantt/page.tsx",
  "src/app/(main)/budget/projects/import/page.tsx",
  "src/app/(main)/budget/projects/change-requests/page.tsx",
];

const GUARD = /\b(requireAuth|requireCap|requireAdmin|requireStaff)\s*\(/;

for (const file of BUDGET_PAGE_FILES) {
  test(`${file}: หน้ามี guard สิทธิ์ของตัวเอง (requireAuth/requireStaff/requireCap/requireAdmin)`, () => {
    const full = path.join(process.cwd(), file);
    assert.ok(fs.existsSync(full), `ไม่พบไฟล์ ${file} — เทสต์นี้ล้าสมัยแล้ว ต้องอัปเดตรายชื่อไฟล์`);
    const src = fs.readFileSync(full, "utf8");
    assert.match(src, GUARD, `${file} ต้องเรียก requireAuth/requireStaff/requireCap/requireAdmin เป็นบรรทัดแรก ๆ ของ page — ห้ามพึ่ง proxy.ts อย่างเดียว (proxy เช็คแค่ session valid ไม่เช็ค role/isActive)`);
  });
}

// budget-aggregate.ts เป็นจุดที่หลายหน้าเรียกร่วมกัน — ต้องมี guard ชั้นที่ 2 ด้วยเผื่อจุดเรียกใหม่
// ในอนาคตลืม guard ที่ page.tsx (defense-in-depth ตามที่คอมเมนต์ในไฟล์นั้นอธิบายไว้)
test("budget-aggregate.ts: getBudgetSummary/getYearlyPlanTotals มี guard ชั้นที่ 2 ของตัวเอง", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/lib/budget-aggregate.ts"), "utf8");
  const fns = ["getBudgetSummary", "getYearlyPlanTotals"];
  for (const fn of fns) {
    const start = src.indexOf(`export async function ${fn}`);
    assert.notEqual(start, -1, `ไม่พบฟังก์ชัน ${fn} — เทสต์นี้ล้าสมัยแล้ว`);
    const next = src.indexOf("\nexport async function ", start + 1);
    const body = src.slice(start, next === -1 ? src.length : next);
    assert.match(body, GUARD, `${fn} ต้องมี guard ของตัวเอง`);
  }
});
