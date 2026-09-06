/**
 * Regression guard ของฟิลด์ที่ drill-down "ดูรายการ" ต้องใช้ใน `load.ts`
 *
 * ตรวจจากซอร์สโดยตรงเพราะ `load.ts` คุย prisma + "server-only" ทดสอบด้วย unit test ปกติไม่ได้ —
 * เพิ่มไว้กันคนแก้ query ทีหลังแล้วลบ select ที่ drill-down ต้องใช้ทิ้งไปเงียบๆ (ตัวเลข KPI ยังถูก
 * แต่ตาราง "ดูรายการ" จะขึ้นช่องว่างแทนชื่อผู้แจ้ง/แผนก/ชื่องาน)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/lib/kpi/load.ts"), "utf-8");

test("select ของ budgetProject มี id + name (ต้องใช้ทำ label/href ของ record Y1)", () => {
  const block = src.slice(src.indexOf("prisma.budgetProject.findMany"), src.indexOf("prisma.budgetProject.findMany") + 600);
  assert.match(block, /\bid:\s*true/);
  assert.match(block, /\bname:\s*true/);
});

test("select ของ systemIncident มี title (ต้องใช้ทำ label ของ record M3)", () => {
  const block = src.slice(src.indexOf("prisma.systemIncident.findMany"), src.indexOf("prisma.systemIncident.findMany") + 400);
  assert.match(block, /\btitle:\s*true/);
});

test("select ของ designRequest มี title/requesterName/workType (ต้องใช้ทำคอลัมน์ของ record G1/G3)", () => {
  const block = src.slice(src.indexOf("prisma.designRequest.findMany"), src.indexOf("prisma.designRequest.findMany") + 800);
  assert.match(block, /\btitle:\s*true/);
  assert.match(block, /\brequesterName:\s*true/);
  assert.match(block, /\bworkType:\s*true/);
});

test("select ของ repairRequest มี reporterName/description (ต้องใช้ทำคอลัมน์ของ record M2/P1)", () => {
  const block = src.slice(src.indexOf("prisma.repairRequest.findMany"), src.indexOf("prisma.repairRequest.findMany") + 900);
  assert.match(block, /\breporterName:\s*true/);
  assert.match(block, /\bdescription:\s*true/);
});
