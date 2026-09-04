import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * เทสต์กันบั๊กย้อนกลับ (regression guard) — ไม่ใช่เทสต์พฤติกรรม
 *
 * 🐛 บั๊กที่เทสต์นี้เกิดมาเพื่อกัน (พบตอน audit 2569-08-21):
 * `upsertProjectActivity` / `upsertProjectIssue` ตรวจสิทธิ์จาก `input.projectId` ที่ผู้ใช้ส่งมาเอง
 * แล้ว `update({ where: { id: input.id } })` ด้วย id ที่ผู้ใช้ส่งมาเองเช่นกัน โดยไม่เคยโหลดของจริง
 * มาดูว่าแถวนั้นอยู่โครงการไหน + ยัด `projectId` ลงใน data ของ update ด้วย
 * ผล: ส่ง id ของแถวในโครงการที่ "อนุมัติแล้ว/ล็อก" คู่กับ projectId ของโครงการร่างที่ตัวเองมีสิทธิ์
 * → ผ่านด่าน แล้วแก้/ย้ายแถวข้ามโครงการได้ (ลบกิจกรรมออกจากแผนที่ล็อกไว้โดยอ้อม)
 *
 * เทสต์นี้อ่านซอร์สตรง ๆ เพราะการทดสอบจริงต้องต่อ DB + สร้าง session ปลอม ซึ่งไฟล์เทสต์ชุดนี้
 * (node:test แบบ pure ไม่มี DB) ทำไม่ได้ — จึงล็อกที่ "รูปร่างของโค้ด" แทน: ต้องมีการโหลดแถวเดิม
 * มาเทียบ projectId ก่อนเสมอ และ data ของ update ต้องไม่มี projectId
 */

const SRC = fs.readFileSync(path.join(process.cwd(), "src/lib/actions/budget-projects.ts"), "utf8");

function bodyOf(fnName: string): string {
  const start = SRC.indexOf(`export async function ${fnName}`);
  assert.notEqual(start, -1, `ไม่พบฟังก์ชัน ${fnName} — เทสต์นี้ล้าสมัยแล้ว ต้องอัปเดต`);
  const next = SRC.indexOf("\nexport async function ", start + 1);
  return SRC.slice(start, next === -1 ? SRC.length : next);
}

for (const fn of ["upsertProjectActivity", "upsertProjectIssue"]) {
  test(`${fn}: ต้องโหลดแถวเดิมมาเทียบ projectId ก่อนแก้ (กัน IDOR ข้ามโครงการ)`, () => {
    const body = bodyOf(fn);
    assert.match(body, /const existing = await prisma\.\w+\.findUnique/,
      "ต้อง findUnique แถวเดิมก่อน ไม่ใช่เชื่อ input.projectId ที่ผู้ใช้ส่งมา");
    assert.match(body, /existing\.projectId !== input\.projectId/,
      "ต้องเทียบว่าแถวนั้นอยู่ในโครงการที่อ้างจริง ไม่งั้นแก้แถวของโครงการอื่นได้");
  });

  test(`${fn}: data ที่ใช้ update ต้องไม่มี projectId (กัน reparent ข้ามโครงการ)`, () => {
    const body = bodyOf(fn);
    // ตัดเอาเฉพาะบล็อก const data = { ... };
    const m = /const data = \{[\s\S]*?\n    \};/.exec(body);
    assert.ok(m, "ไม่พบบล็อก const data — โครงสร้างเปลี่ยนไป ต้องทบทวนเทสต์นี้");
    assert.doesNotMatch(m[0], /^\s*projectId:/m,
      "projectId ต้องไม่อยู่ใน data ที่ส่งเข้า update — ให้ใส่เฉพาะตอน create เท่านั้น");
  });
}

test("toggleActivityWeek: ใช้ deleteMany ไม่ใช่ delete (กัน P2025 ตอนสองคนปลดช่องพร้อมกัน)", () => {
  const body = bodyOf("toggleActivityWeek");
  assert.match(body, /deleteMany\(\{ where: \{ activityId, slot \} \}\)/,
    "delete() แบบเจาะ id จะโยน P2025 ใส่คนที่มาทีหลัง ทั้งที่ผลลัพธ์ที่ต้องการเกิดขึ้นแล้ว");
});

/**
 * 🐛 บั๊กที่เทสต์นี้เกิดมาเพื่อกัน (พบตอน audit 2569-09-05): deleteProjectIssue เดิม
 * `prisma.budgetProjectIssue.delete({ where: { id } })` ตรงๆ ไม่โหลดแถวมาดูก่อนเลย — ลบ id ที่
 * ไม่มีอยู่จริงโยน Prisma error ดิบใส่ผู้ใช้ และลบปัญหาของโครงการที่ถูกลบเข้าถังขยะไปแล้วยังทำได้เงียบๆ
 */
test("deleteProjectIssue: ต้องโหลดแถวเดิม+โครงการมาเช็คก่อนลบ (กันลบปัญหาของโครงการที่ถูกลบไปแล้ว)", () => {
  const body = bodyOf("deleteProjectIssue");
  assert.match(body, /const existing = await prisma\.budgetProjectIssue\.findUnique/,
    "ต้อง findUnique แถวเดิมก่อนลบ ไม่ใช่ delete({where:{id}}) ตรงๆ");
  assert.match(body, /existing\.project\.deletedAt/,
    "ต้องเช็คว่าโครงการแม่ยังไม่ถูกลบก่อนแก้ไข/ลบปัญหาของมัน");
});

/**
 * 🐛 บั๊กที่เทสต์นี้เกิดมาเพื่อกัน (พบตอน audit 2569-09-05): upsertBudgetProject/deleteBudgetProject
 * ใน budget.ts ไม่เช็ค isProjectLocked เลย — โครงการที่อนุมัติแล้วยังแก้/ลบได้ด้วยสิทธิ์แค่ budget:write
 * ทั้งที่กิจกรรม/ผลงานรายสัปดาห์ของโครงการเดียวกันถูกล็อกไว้แล้ว (assertProjectEditable ด้านบน)
 */
const BUDGET_SRC = fs.readFileSync(path.join(process.cwd(), "src/lib/actions/budget.ts"), "utf8");
function budgetBodyOf(fnName: string): string {
  const start = BUDGET_SRC.indexOf(`export async function ${fnName}`);
  assert.notEqual(start, -1, `ไม่พบฟังก์ชัน ${fnName} — เทสต์นี้ล้าสมัยแล้ว ต้องอัปเดต`);
  const next = BUDGET_SRC.indexOf("\nexport async function ", start + 1);
  return BUDGET_SRC.slice(start, next === -1 ? BUDGET_SRC.length : next);
}

test("upsertBudgetProject: ต้องเช็ค isProjectLocked ก่อนแก้หัวโครงการที่มีอยู่แล้ว", () => {
  const body = budgetBodyOf("upsertBudgetProject");
  assert.match(body, /isProjectLocked\(existing\.docStatus\)/,
    "ต้องล็อกหัวโครงการ (ชื่อ/งบ/วันที่/สถานะ/PIC) เหมือนกิจกรรม เมื่อ docStatus=approved");
});

test("deleteBudgetProject: โครงการที่อนุมัติแล้วต้องลบไม่ได้เลย + ต้อง soft delete ไม่ใช่ prisma.delete ตรงๆ", () => {
  const body = budgetBodyOf("deleteBudgetProject");
  assert.match(body, /isProjectLocked\(existing\.docStatus\)/,
    "ต้องเช็คว่าโครงการอนุมัติแล้วหรือยังก่อนลบ");
  assert.doesNotMatch(body, /prisma\.budgetProject\.delete\(/,
    "ห้าม hard delete ตรงๆ อีกต่อไป — ต้องเขียน deletedAt แทน (มีถังขยะให้กู้คืนแล้ว)");
  assert.match(body, /data: \{ deletedAt: new Date\(\) \}/,
    "ต้อง soft delete ด้วย update deletedAt");
});
