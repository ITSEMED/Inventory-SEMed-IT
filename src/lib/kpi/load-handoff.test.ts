/**
 * Regression guard ของจุดหยุดนาฬิกา SLA ใน `load.ts`
 *
 * บั๊กจริง 2569-09-06 (RQ-20260903-0003): `handedOffAt` เคยผูกกับ "สถานะปัจจุบันเป็น converted"
 * นาฬิกาจึงหยุดเฉพาะตอนใบยังค้างอยู่ในสถานะนั้น พอปิดคำร้องหลังรับของกลับมา ค่านี้กลายเป็น null
 * แล้วสูตร M2 ตกกลับไปใช้ `closedAt` → งานที่ส่งต่อทันเวลากลายเป็น "เกิน SLA" ย้อนหลัง
 *
 * ตรวจจากซอร์สโดยตรงเพราะ `load.ts` คุย prisma + "server-only" ทดสอบด้วย unit test ปกติไม่ได้
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(process.cwd(), "src/lib/kpi/load.ts"), "utf-8");
const handoffLine = src.split("\n").find((l) => l.trimStart().startsWith("handedOffAt:"));

test("handedOffAt มาจากใบซ่อมที่ผูกอยู่ ไม่ใช่สถานะปัจจุบันของคำร้อง", () => {
  assert.ok(handoffLine, "ไม่พบบรรทัด handedOffAt ใน kpi/load.ts");
  assert.match(handoffLine!, /convertedTicket\b/);
  assert.doesNotMatch(
    handoffLine!,
    /status\s*===\s*"converted"/,
    'ห้ามผูกจุดหยุดนาฬิกากับสถานะปัจจุบัน — ปิดคำร้องแล้วนาฬิกาจะย้อนกลับไปนับถึง closedAt'
  );
});
