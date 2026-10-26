import { test } from "node:test";
import assert from "node:assert/strict";
import { bytesPerDay, cctvTotals, nvrIncomingClass, presetKbps, requiredTb, retentionDays, type CctvGroup } from "./cctv";

const cam = (o: Partial<CctvGroup> = {}): CctvGroup => ({ name: "กล้อง", channels: 1, codec: "H.264", resolution: "12mp", fps: 25, kbps: 20480, ...o });

// ค่าทั้งหมดในไฟล์นี้อ่านจากหน้า Hikvision Storage and Network Calculator จริง (2569-10-26)
// 12MP H.264 · ดิสก์ 4 TB · บันทึก 24 ชม. — docs/superpowers/specs/2026-10-26-it-tools-wave1-design.md
test("bitrate เริ่มต้นตาม fps ตรงกับ Hikvision (12MP H.264)", () => {
  const seen: [number, number][] = [[50, 40960], [25, 20480], [22, 17408], [20, 15360], [18, 13312], [15, 10240], [12, 9728], [10, 7680], [5, 7680]];
  for (const [fps, kbps] of seen) assert.equal(presetKbps("12mp", "H.264", fps), kbps, `${fps} fps`);
});

test("bitrate เริ่มต้นเลือกแถวตาม codec และความละเอียด", () => {
  assert.equal(presetKbps("4mp", "H.265", 25), 4096);
  assert.equal(presetKbps("8mp", "H.265+", 20), 3072);
  assert.equal(presetKbps("2mp", "H.264+", 10), 1136);
});

test("ดิสก์ 4 TB เก็บได้กี่วัน ตรงกับ Hikvision (ปัดลงเป็นวัน)", () => {
  const seen: [number, number][] = [[20480, 18], [17408, 21], [15360, 24], [13312, 27], [10240, 36], [7680, 48]];
  for (const [kbps, days] of seen) assert.equal(retentionDays(4, [cam({ kbps })], 24), days, `${kbps} Kbps`);
});

test("เก็บ 1 สัปดาห์ที่ 20480 Kbps ต้องใช้ราว 1.55 TB (Hikvision ปัดแสดง 1.6)", () => {
  assert.equal(Math.round(requiredTb(7, [cam()], 24) * 100) / 100, 1.55);
});

test("ไบต์ต่อวันคูณจำนวนกล้องและชั่วโมงที่บันทึก", () => {
  const full = bytesPerDay(cam({ channels: 1 }), 24);
  assert.equal(full, (20480 * 1000) / 8 * 86400);
  assert.equal(bytesPerDay(cam({ channels: 3 }), 12), full * 3 / 2);
});

test("รวมหลายกลุ่ม: กล้อง bitrate และไบต์ต่อวัน", () => {
  const t = cctvTotals([cam({ channels: 12, kbps: 4096 }), cam({ channels: 4, kbps: 3072 })], 24);
  assert.equal(t.channels, 16);
  assert.equal(t.kbps, 12 * 4096 + 4 * 3072);
  assert.equal(Math.round(t.bytesPerDay / 1e9), 531 + 133);
});

test("ค่าที่คำนวณไม่ได้คืน null แทนตัวเลขผิด ๆ", () => {
  assert.equal(retentionDays(0, [cam()], 24), null);
  assert.equal(retentionDays(4, [], 24), null);
  assert.equal(retentionDays(4, [cam({ channels: 0 })], 24), null);
  assert.equal(retentionDays(4, [cam()], 0), null);
});

test("รุ่น NVR ตามแบนด์วิดท์ขาเข้า — เกินรุ่นใหญ่สุดคืน null", () => {
  assert.equal(nvrIncomingClass(61.4), 80);
  assert.equal(nvrIncomingClass(40), 40);
  assert.equal(nvrIncomingClass(320.1), null);
});
