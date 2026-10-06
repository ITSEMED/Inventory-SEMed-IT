import { test } from "node:test";
import assert from "node:assert/strict";
import { groupRepairAudit, repairRailSteps, repairTicketHero, thaiDayIndex, type RepairHeroInput } from "./repair-ticket-view";

// "ตอนนี้" = 5 ต.ค. 2569 10:00 เวลาไทย
const NOW = new Date("2026-10-05T03:00:00Z").getTime();
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const fmt = (x: Date) => x.toISOString().slice(0, 10);
const base: RepairHeroInput = { type: "repair", status: "in_progress", hasVendor: true, createdAt: new Date("2026-09-26T02:12:00Z"), sentDate: d("2026-09-26"), expectedReturn: null, returnedDate: null };

test("thaiDayIndex: เที่ยงคืน UTC กับ 23:59 เวลาไทยของวันเดียวกันได้เลขวันเดียวกัน", () => {
  assert.equal(thaiDayIndex(d("2026-10-05").getTime()), thaiDayIndex(new Date("2026-10-05T16:59:00Z").getTime()));
  assert.equal(thaiDayIndex(new Date("2026-10-05T17:00:00Z").getTime()), thaiDayIndex(d("2026-10-05").getTime()) + 1);
});

test("repairTicketHero: เลยกำหนดคืน → ตัวเลข = จำนวนวันที่เลย สีวิกฤต", () => {
  const h = repairTicketHero({ ...base, expectedReturn: d("2026-10-02") }, NOW, 30, fmt);
  assert.equal(h.n, "3");
  assert.equal(h.unit, "วัน เลยกำหนดคืน");
  assert.equal(h.tone, "crit");
  assert.equal(h.note, "อยู่ที่ร้านมา 9 วัน");
  assert.equal(h.kv[1].tone, "crit");
});

test("repairTicketHero: ครบกำหนดวันนี้ ยังไม่นับเป็นเลยกี่วัน แต่เตือน", () => {
  const h = repairTicketHero({ ...base, expectedReturn: d("2026-10-05") }, NOW, 30, fmt);
  assert.equal(h.n, "9");
  assert.equal(h.unit, "วัน ตั้งแต่ส่งซ่อม");
  assert.equal(h.tone, "warn");
  assert.equal(h.note, "ครบกำหนดคืนวันนี้");
});

test("repairTicketHero: ยังไม่ถึงกำหนด → บอกว่าเหลือกี่วัน", () => {
  const h = repairTicketHero({ ...base, expectedReturn: d("2026-10-16") }, NOW, 30, fmt);
  assert.equal(h.n, "9");
  assert.equal(h.tone, "");
  assert.equal(h.note, "อีก 11 วันถึงกำหนดคืน");
});

test("repairTicketHero: รออะไหล่ นับจากวันเปิดใบ เตือนเมื่อถึงเกณฑ์", () => {
  const t = { ...base, type: "internal", status: "waiting_parts", hasVendor: false, createdAt: new Date("2026-08-25T06:44:00Z"), sentDate: d("2026-08-25") };
  const h = repairTicketHero(t, NOW, 30, fmt);
  assert.equal(h.n, "41");
  assert.equal(h.unit, "วัน เปิดใบมาแล้ว");
  assert.equal(h.tone, "warn");
  assert.match(h.note ?? "", /เกิน 30 วัน/);
  assert.equal(h.kv[0].k, "เริ่มซ่อม");
  assert.equal(repairTicketHero(t, NOW, 60, fmt).tone, "");
});

test("repairTicketHero: ปิดแล้ว → วันรวมจากส่งถึงรับคืน + เทียบกับวันที่คาดไว้", () => {
  const t = { ...base, type: "claim", status: "returned", sentDate: d("2026-08-27"), expectedReturn: d("2026-09-15"), returnedDate: d("2026-09-15") };
  const h = repairTicketHero(t, NOW, 30, fmt);
  assert.equal(h.n, "19");
  assert.equal(h.unit, "วัน จากส่งเคลมถึงรับคืน");
  assert.equal(h.note, "รับคืนตรงวันที่คาดไว้");
  assert.equal(repairTicketHero({ ...t, returnedDate: d("2026-09-18") }, NOW, 30, fmt).note, "รับคืนช้ากว่าที่คาดไว้ 3 วัน");
  assert.equal(repairTicketHero({ ...t, expectedReturn: null }, NOW, 30, fmt).note, null);
});

test("repairTicketHero: ยกเลิก → ไม่มีตัวเลข", () => {
  const h = repairTicketHero({ ...base, status: "cancelled" }, NOW, 30, fmt);
  assert.equal(h.n, null);
});

test("repairRailSteps: ใบที่กำลังซ่อม ขั้นปัจจุบันคือขั้นที่ 3 และขั้นรับคืนบอกวันคาด", () => {
  const { steps, current } = repairRailSteps({ type: "repair", status: "in_progress", createdAt: base.createdAt, sentDate: d("2026-09-26"), expectedReturn: d("2026-10-02") }, fmt, fmt);
  assert.deepEqual(steps.map((s) => s.state), ["ok", "ok", "now", ""]);
  assert.equal(current, 2);
  assert.equal(steps[2].label, "กำลังซ่อม");
  assert.equal(steps[2].sub, "ตอนนี้");
  assert.equal(steps[3].sub, "คาด 2026-10-02");
});

test("repairRailSteps: ใบปิดแล้ว ขั้นสุดท้ายเป็นขั้นปัจจุบัน · ใบซ่อมภายในใช้คำว่าเริ่มซ่อม", () => {
  const { steps, current } = repairRailSteps({ type: "internal", status: "returned", createdAt: base.createdAt, sentDate: d("2026-09-26"), returnedDate: d("2026-09-30") }, fmt, fmt);
  assert.equal(current, 3);
  assert.equal(steps[3].state, "now");
  assert.equal(steps[1].label, "เริ่มซ่อม");
  assert.equal(steps[2].sub, "ผ่านแล้ว");
});

const human = (s: string | null) => (s ?? "-").replace(/in_progress/g, "กำลังซ่อม").replace(/waiting_parts/g, "รออะไหล่");
const at = (sec: number) => new Date(Date.UTC(2026, 7, 25, 6, 44, sec));

test("groupRepairAudit: ยุบการสลับสถานะที่ติดกันของคนเดียวกันเป็นรายการเดียว", () => {
  const out = groupRepairAudit([
    { id: 4, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: in_progress→waiting_parts", byEmail: "a@x", createdAt: at(48) },
    { id: 3, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: waiting_parts→in_progress", byEmail: "a@x", createdAt: at(46) },
    { id: 2, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: in_progress→waiting_parts", byEmail: "a@x", createdAt: at(42) },
    { id: 1, action: "create", summary: "เปิดใบงานซ่อม", byEmail: "a@x", createdAt: at(31) },
  ], human);
  assert.equal(out.length, 2);
  assert.equal(out[0].count, 3);
  assert.equal(out[0].text, "สลับสถานะ 3 ครั้ง ล่าสุดเป็น รออะไหล่");
  assert.equal(out[0].sub, "กำลังซ่อม → รออะไหล่ → กำลังซ่อม → รออะไหล่");
  assert.equal(out[1].text, "เปิดใบงานซ่อม");
});

test("groupRepairAudit: ไม่ยุบข้ามคน ข้ามช่วงเวลา หรือแถวที่แก้อย่างอื่นด้วย", () => {
  const out = groupRepairAudit([
    { id: 5, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: in_progress→waiting_parts", byEmail: "a@x", createdAt: new Date("2026-08-26T06:00:00Z") },
    { id: 4, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: waiting_parts→in_progress", byEmail: "b@x", createdAt: new Date("2026-08-26T05:59:00Z") },
    { id: 3, action: "update", summary: "แก้ไขใบซ่อม: สถานะ: in_progress→waiting_parts", byEmail: "b@x", createdAt: new Date("2026-08-26T05:00:00Z") },
    { id: 2, action: "update", summary: "แก้ไขใบซ่อม: อาการ: ก→ข", byEmail: "b@x", createdAt: new Date("2026-08-26T04:59:00Z") },
  ], human);
  assert.equal(out.length, 4);
  assert.equal(out[0].text, "เปลี่ยนสถานะ กำลังซ่อม → รออะไหล่");
  assert.equal(out[3].text, "แก้ไขใบซ่อม: อาการ: ก→ข");
});
