/**
 * Regression guard ของบั๊ก SLA ใน `service-desk-overview.ts` (แก้ 2569-09-06)
 *
 * ไฟล์นี้เคยคำนวณเส้นตาย SLA เองจาก `cfg.slaHours[...]` ตรง ๆ ทั้งที่ `row-mapper.ts` เขียนคำเตือน
 * ห้ามไว้ชัดเจนตั้งแต่รอบก่อนหน้า (ห้ามกลับไปคำนวณจาก cfg ตรง ๆ อีก) — ทำให้ธง "เกินกำหนด" บนแดชบอร์ด
 * รวมกับตัวเลขบนบอร์ดจริง/รายงาน KPI ไม่ตรงกันทันทีที่มีใครตั้ง SLA ต่อ stream
 *
 * ตรวจจากซอร์สโดยตรงเพราะไฟล์นี้เป็น "server-only" + prisma ทดสอบด้วย unit test ปกติไม่ได้
 *
 * ครอบ `service-desk-report.ts` ด้วย (เพิ่ม 2569-09-08 — ตอนเพิ่มแท็บ "คำร้องทั้งหมด" ย้ายส่วน
 * ตัดสิน SLA ของงานกราฟิกมาไว้ที่ไฟล์นี้) กันไม่ให้ตรรกะ SLA ย้ายไปไฟล์ใหม่แล้วหลุดออกนอกสายตาเทสต์นี้
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FILES = ["src/lib/service-desk-overview.ts", "src/lib/service-desk-report.ts"];

test("ห้ามคำนวณ SLA เองจาก cfg.sla*Minutes ตรง ๆ อีก — ต้องผ่าน mergeStreamSla เสมอ", () => {
  const combined = FILES.map((f) => readFileSync(join(process.cwd(), f), "utf-8")).join("\n");
  assert.doesNotMatch(combined, /cfg\.sla(?:Resolve|Respond)Minutes\[/, "พบการอ่าน cfg.slaResolveMinutes/slaRespondMinutes ตรง ๆ — ต้องใช้ mergeStreamSla()/slaMinutesFor() แทน");
  assert.match(combined, /mergeStreamSla\(/);
  assert.match(combined, /computePausedBusinessMinutes\(/);
  assert.match(combined, /computeEffectiveDueDate\(/);
});
