import { test } from "node:test";
import assert from "node:assert/strict";
import { toDesignRow, dueInfo, DESIGN_NEXT, DESIGN_TONE, DESIGN_STEPS } from "./view";
import { DESIGN_STATUS_ORDER } from "./status";

const base = {
  id: 1, requestNo: "DG-20261001-0001", title: "โปสเตอร์", workType: "โปสเตอร์", requesterName: "ก", department: { name: "การตลาด" },
  assignedToEmail: null, requestedDueDate: new Date("2026-10-07T00:00:00Z"), createdAt: new Date("2026-10-01T02:00:00Z"),
  acceptedAt: null, deliveredAt: null, closedAt: null, attachments: [], pauses: [],
};
// 5 ต.ค. 2569 10:00 น. เวลาไทย
const NOW = new Date("2026-10-05T03:00:00Z");

test("ยังไม่ยืนยันวันส่ง: ไม่มีกำหนด ไม่นับว่าเลย", () => {
  const r = toDesignRow({ ...base, status: "new", committedDueDate: null }, { now: NOW });
  assert.equal(r.dueKey, null);
  assert.equal(r.late, false);
  assert.equal(dueInfo(r).text, "ยังไม่ยืนยันวันส่ง");
});

test("ไม่เคยหยุดนาฬิกา: กำหนดส่งจริง = วันที่ยืนยัน", () => {
  const r = toDesignRow({ ...base, status: "in_progress", committedDueDate: new Date("2026-10-07T00:00:00Z") }, { now: NOW });
  assert.equal(r.dueKey, "2026-10-07");
  assert.equal(r.daysLeft, 2);
  assert.deepEqual(dueInfo(r), { tone: "", text: "เหลือ 2 วัน" });
});

test("เลยกำหนด: บอกจำนวนวันและเป็นโทนแดง", () => {
  const r = toDesignRow({ ...base, status: "in_progress", committedDueDate: new Date("2026-10-02T00:00:00Z") }, { now: NOW });
  assert.equal(r.late, true);
  assert.deepEqual(dueInfo(r), { tone: "crit", text: "เลยกำหนด 3 วัน" });
});

test("ครบกำหนดวันนี้ก่อนเวลาเลิกงาน ยังไม่นับว่าเลย", () => {
  const r = toDesignRow({ ...base, status: "review", committedDueDate: new Date("2026-10-05T00:00:00Z") }, { now: NOW });
  assert.equal(r.late, false);
  assert.deepEqual(dueInfo(r), { tone: "warn", text: "ครบกำหนดวันนี้" });
});

test("หยุดนาฬิกาแล้วกลับมาทำ: กำหนดส่งจริงถูกเลื่อนออก", () => {
  const r = toDesignRow({
    ...base, status: "in_progress", committedDueDate: new Date("2026-10-05T00:00:00Z"),
    // หยุด 1 วันทำการเต็ม (พฤหัส 1 ต.ค. 09:00 → ศุกร์ 2 ต.ค. 09:00 เวลาไทย)
    pauses: [{ startedAt: new Date("2026-10-01T02:00:00Z"), endedAt: new Date("2026-10-02T02:00:00Z") }],
  }, { now: NOW });
  assert.ok(r.pausedMinutes > 0);
  assert.ok(r.dueKey! > "2026-10-05", `กำหนดส่งจริงต้องเลื่อนออก ได้ ${r.dueKey}`);
  assert.equal(r.late, false);
});

test("กำลังหยุดนาฬิกา: ขึ้นว่านาฬิกาหยุด ไม่ขึ้นว่าเลยกำหนด", () => {
  const r = toDesignRow({
    ...base, status: "waiting_info", committedDueDate: new Date("2026-10-05T00:00:00Z"),
    pauses: [{ startedAt: new Date("2026-10-02T03:00:00Z"), endedAt: null }],
  }, { now: NOW });
  assert.equal(r.hasOpenPause, true);
  assert.equal(dueInfo(r).text, "นาฬิกาหยุดอยู่");
});

test("ส่งแล้ว: เทียบเวลาส่งจริงกับกำหนดส่งจริง", () => {
  const onTime = toDesignRow({ ...base, status: "delivered", committedDueDate: new Date("2026-10-02T00:00:00Z"), deliveredAt: new Date("2026-10-01T08:00:00Z"), closedAt: new Date("2026-10-01T08:00:00Z") }, { now: NOW });
  const late = toDesignRow({ ...base, status: "delivered", committedDueDate: new Date("2026-09-26T00:00:00Z"), deliveredAt: new Date("2026-09-29T04:00:00Z"), closedAt: new Date("2026-09-29T04:00:00Z") }, { now: NOW });
  assert.equal(onTime.deliveredLate, false);
  assert.equal(late.deliveredLate, true);
  assert.equal(late.late, false, "งานที่ส่งแล้วไม่นับเป็นงานค้างเลยกำหนด");
  assert.equal(dueInfo(late).tone, "crit");
});

test("แถวต้องเป็นค่าที่ผ่าน JSON ได้ครบ (ส่งข้าม RSC / unstable_cache)", () => {
  const r = toDesignRow({ ...base, status: "accepted", committedDueDate: new Date("2026-10-13T00:00:00Z"), acceptedAt: new Date("2026-10-02T06:30:00Z") }, { now: NOW, nameOf: () => "วุฒินันท์" });
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test("ทุกสถานะมีสี และปุ่มขั้นถัดไปครบ · งานที่จบแล้วไม่มีปุ่ม", () => {
  for (const s of DESIGN_STATUS_ORDER) {
    assert.ok(DESIGN_TONE[s], `ไม่มีสีของ ${s}`);
    assert.ok(Array.isArray(DESIGN_NEXT[s]));
  }
  assert.equal(DESIGN_NEXT.delivered.length, 0);
  assert.equal(DESIGN_NEXT.cancelled.length, 0);
  assert.ok(!DESIGN_STEPS.some((s) => s.key === "waiting_info"), "หยุดรอข้อมูลไม่ใช่ขั้นบนราง");
});
