/**
 * Regression guard ของบั๊ก SLA ใน `service-desk-overview.ts` (แก้ 2569-09-06)
 *
 * ไฟล์นี้เคยคำนวณเส้นตาย SLA เองจาก `cfg.slaHours[...]` ตรง ๆ ทั้งที่ `row-mapper.ts` เขียนคำเตือน
 * ห้ามไว้ชัดเจนตั้งแต่รอบก่อนหน้า (ห้ามกลับไปคำนวณจาก cfg ตรง ๆ อีก) — ทำให้ธง "เกินกำหนด" บนแดชบอร์ด
 * รวมกับตัวเลขบนบอร์ดจริง/รายงาน KPI ไม่ตรงกันทันทีที่มีใครตั้ง SLA ต่อ stream
 *
 * ตรวจจากซอร์สโดยตรงเพราะไฟล์นี้เป็น "server-only" + prisma ทดสอบด้วย unit test ปกติไม่ได้
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/lib/service-desk-overview.ts"), "utf-8");

test("ห้ามคำนวณ SLA เองจาก cfg.slaHours ตรง ๆ อีก — ต้องผ่าน mergeStreamSla เสมอ", () => {
  assert.doesNotMatch(src, /cfg\.slaHours\[/, "พบการอ่าน cfg.slaHours ตรง ๆ — ต้องใช้ mergeStreamSla()/slaMinutesFor() แทน");
  assert.match(src, /mergeStreamSla\(/);
  assert.match(src, /computePausedBusinessMinutes\(/);
  assert.match(src, /computeEffectiveDueDate\(/);
});
