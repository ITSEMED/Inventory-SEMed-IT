import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPdpaBreachAlerts, buildPdpaRequestAlerts } from "./pdpa-alerts";

const H = 3_600_000;

test("buildPdpaBreachAlerts: ยังทัน vs เลย 72 ชม. · เรียงจากเร่งสุด · ไม่มีชื่อเจ้าของข้อมูล", () => {
  const now = Date.parse("2026-10-19T10:00:00Z");
  const items = buildPdpaBreachAlerts([
    { id: 1, breachNo: "BR-2569-0001", title: "ส่งอีเมลผิดคน", discoveredAt: new Date(now - 10 * H) },
    { id: 2, breachNo: "BR-2569-0002", title: "โน้ตบุ๊กหาย", discoveredAt: new Date(now - 80 * H) },
  ], now);
  assert.deepEqual(items.map((i) => i.entityId), [2, 1]);
  assert.equal(items[0].conditionParts, "late");
  assert.match(items[0].sub, /เลยกำหนดแจ้ง สคส\. 72 ชม\. มาแล้ว 8:00/);
  assert.equal(items[1].conditionParts, "open");
  assert.match(items[1].sub, /ภายใน 62:00 ชม\./);
  assert.equal(items[0].href, "/pdpa?tab=breach");
});

test("buildPdpaRequestAlerts: เอาเฉพาะที่เหลือ ≤7 วันหรือเลยแล้ว · conditionParts เปลี่ยนตามขั้น", () => {
  const items = buildPdpaRequestAlerts([
    { id: 1, requestNo: "DSR-2569-0001", requestType: "access", dueDate: "2026-10-30" },
    { id: 2, requestNo: "DSR-2569-0002", requestType: "erase", dueDate: "2026-10-19" },
    { id: 3, requestNo: "DSR-2569-0003", requestType: "rectify", dueDate: "2026-10-17" },
    { id: 4, requestNo: "DSR-2569-0004", requestType: "object", dueDate: "2026-10-24" },
  ], "2026-10-19");
  assert.deepEqual(items.map((i) => i.entityId), [3, 2, 4]);
  assert.equal(items[0].conditionParts, "2026-10-17:late");
  assert.equal(items[0].days, -2);
  assert.equal(items[1].sub, "ครบกำหนดตอบวันนี้");
  assert.match(items[2].sub, /ภายใน 5 วัน/);
  assert.match(items[0].name, /^DSR-2569-0003 · ขอแก้ไข/);
});
