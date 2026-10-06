import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRibbon, dayBar, dayDiff, lateMinutes, needsExpense, shiftKey, shortDate, shortDateYear, dowOf, visitWait, type ViewRound } from "./visit-view.pure";

const TODAY = "2026-10-06";
const round = (p: Partial<ViewRound>): ViewRound => ({
  roundNo: 1, visitDate: TODAY, scheduledTime: null, startTime: null, endTime: null, technicianName: null,
  outcome: "hold", holdReason: null, holdNote: null, signedAt: null, ...p,
});

test("วันที่: นับวัน เลื่อนวัน และข้อความไทย", () => {
  assert.equal(dayDiff("2026-10-06", "2026-10-08"), 2);
  assert.equal(dayDiff("2026-10-06", "2026-10-03"), -3);
  assert.equal(shiftKey("2026-10-30", 3), "2026-11-02");
  assert.equal(shortDate("2026-10-08"), "8 ต.ค.");
  assert.equal(shortDateYear("2026-10-08"), "8 ต.ค. 69");
  assert.equal(dowOf("2026-10-06"), "อ.");
});

test("ใบงานที่ไม่มีรอบ → ให้เพิ่มรอบ", () => {
  const w = visitWait([], TODAY, "14:20");
  assert.equal(w.step, "none");
  assert.equal(w.action.key, "add");
  assert.equal(w.round, null);
});

test("นัดไว้ข้างหน้า → รอช่าง สีกลาง บอกจำนวนวัน", () => {
  const w = visitWait([round({ visitDate: "2026-10-08T00:00:00.000Z", scheduledTime: "09:00" })], TODAY, "14:20");
  assert.equal(w.step, "upcoming");
  assert.equal(w.kind, "vendor");
  assert.equal(w.note, "8 ต.ค. 09:00 น. · อีก 2 วัน");
  assert.equal(w.action.key, "move");
});

test("ถึงวันนัด ยังไม่มีเวลาเข้า → ปุ่มบันทึกเวลาเข้า", () => {
  const w = visitWait([round({ scheduledTime: "10:00" })], TODAY, "14:20");
  assert.equal(w.step, "due");
  assert.equal(w.tone, "warn");
  assert.equal(w.action.key, "start");
});

test("เลยวันนัดแล้วยังไม่เข้า → แดง บอกจำนวนวันที่เลย", () => {
  const w = visitWait([round({ visitDate: "2026-10-03", scheduledTime: "09:00" })], TODAY, "14:20");
  assert.equal(w.step, "missed");
  assert.equal(w.tone, "crit");
  assert.equal(w.title, "เลยวันนัด 3 วัน ช่างยังไม่เข้า");
});

test("มีเวลาเข้าวันนี้ ยังไม่มีเวลาออก → ช่างอยู่หน้างาน (ไม่ใช่ 'เซ็นแล้ว')", () => {
  const w = visitWait([round({ scheduledTime: "13:30", startTime: "13:42" })], TODAY, "14:20");
  assert.equal(w.step, "onsite");
  assert.equal(w.kind, "vendor");
  assert.equal(w.note, "เข้า 13:42 น. · ผ่านมา 38 น.");
  assert.equal(w.action.key, "end");
});

test("มีเวลาเข้าของวันก่อน ไม่มีเวลาออก → ลืมลงเวลาออก ไม่ใช่ช่างยังอยู่", () => {
  const w = visitWait([round({ visitDate: "2026-10-02", startTime: "13:10" })], TODAY, "14:20");
  assert.equal(w.step, "unclosed");
  assert.equal(w.kind, "sign");
  assert.equal(w.action.key, "end");
});

test("ออกแล้ว ยังไม่เซ็น → ให้ช่างเซ็น ไม่ว่าผลของรอบเป็นอะไร", () => {
  const w = visitWait([round({ visitDate: "2026-09-30", startTime: "14:05", endTime: "16:30", outcome: "done" })], TODAY, "14:20");
  assert.equal(w.step, "sign");
  assert.equal(w.action.key, "sign");
});

test("เซ็นแล้วแต่รอบค้าง → ต้องนัดรอบใหม่ พร้อมเหตุผล", () => {
  const w = visitWait([round({ visitDate: "2026-10-02", startTime: "13:10", endTime: "15:40", signedAt: "2026-10-02T08:41:00Z", holdReason: "parts", holdNote: "รอบอร์ดควบคุม" })], TODAY, "14:20");
  assert.equal(w.step, "rebook");
  assert.equal(w.title, "ค้างเพราะรออะไหล่");
  assert.equal(w.note, "รอบอร์ดควบคุม · ต้องนัดช่างรอบใหม่");
  assert.equal(w.action.key, "add");
});

test("ค้างเพราะ 'อื่นๆ' ใช้ข้อความที่พิมพ์เป็นเหตุผล ไม่พิมพ์ซ้ำในบรรทัดรอง", () => {
  const w = visitWait([round({ signedAt: "2026-10-06T03:00:00Z", startTime: "09:00", endTime: "10:00", holdReason: "other", holdNote: "ไฟดับทั้งตึก" })], TODAY, null);
  assert.equal(w.title, "ค้างเพราะไฟดับทั้งตึก");
  assert.equal(w.note, "ต้องนัดช่างรอบใหม่");
});

test("จบงานและเซ็นแล้ว → รอเราปิดงาน", () => {
  const w = visitWait([round({ visitDate: "2026-10-01", startTime: "10:05", endTime: "11:20", outcome: "done", signedAt: "2026-10-01T04:21:00Z" })], TODAY, "14:20");
  assert.equal(w.step, "close");
  assert.equal(w.tone, "ok");
});

test("รอบที่มีลายเซ็นแต่ไม่มีเวลาเข้า-ออก (ข้อมูลรุ่นเก่า) ถือว่าจบรอบแล้ว", () => {
  const w = visitWait([round({ visitDate: "2026-07-27", signedAt: "2026-07-27T07:00:00Z", outcome: "done" })], TODAY, "14:20");
  assert.equal(w.step, "close");
});

test("อ่านจากรอบล่าสุดตามเลขรอบ ไม่ใช่ลำดับในอาร์เรย์", () => {
  const w = visitWait([
    round({ roundNo: 2, startTime: "13:42" }),
    round({ roundNo: 1, visitDate: "2026-09-29", startTime: "09:30", endTime: "11:00", signedAt: "2026-09-29T04:04:00Z", holdReason: "parts" }),
  ], TODAY, "14:20");
  assert.equal(w.step, "onsite");
  assert.equal(w.round?.roundNo, 2);
});

test("ช้ากว่านัด: ไม่มีเวลาครบ = null · มาก่อนเวลา = 0", () => {
  assert.equal(lateMinutes({ scheduledTime: "13:30", startTime: "13:42" }), 12);
  assert.equal(lateMinutes({ scheduledTime: "13:30", startTime: "13:10" }), 0);
  assert.equal(lateMinutes({ scheduledTime: null, startTime: "13:10" }), null);
});

test("แถบวัน: 8 วันเริ่มวันนี้ เรียงตามเวลานัด รอบนอกช่วงไม่เข้า", () => {
  const visits = [
    { no: "A", rounds: [round({ scheduledTime: "13:30" }), round({ roundNo: 2, visitDate: "2026-10-14" })] },
    { no: "B", rounds: [round({ scheduledTime: "10:00" })] },
    { no: "C", rounds: [round({ visitDate: "2026-10-03" }), round({ roundNo: 2, visitDate: "2026-10-13", scheduledTime: null })] },
  ];
  const days = buildRibbon(visits, TODAY);
  assert.equal(days.length, 8);
  assert.equal(days[0].key, TODAY);
  assert.deepEqual(days[0].events.map((e) => e.visit.no), ["B", "A"]);
  assert.equal(days[7].key, "2026-10-13");
  assert.deepEqual(days[7].events.map((e) => e.visit.no), ["C"]);
  assert.equal(days.reduce((n, d) => n + d.events.length, 0), 3);
});

test("แถบเวลา: แกน 08–18 ตำแหน่งเป็นเปอร์เซ็นต์", () => {
  const b = dayBar({ scheduledTime: "09:00", startTime: "09:30", endTime: "11:00" }, null);
  assert.equal(b.fromHour, 8);
  assert.equal(b.toHour, 18);
  assert.equal(b.sched, 10);
  assert.equal(b.start, 15);
  assert.equal(b.end, 30);
  assert.equal(b.live, false);
  assert.equal(b.ticks[0].label, "08:00");
  assert.equal(b.ticks.at(-1)?.pct, 100);
});

test("แถบเวลา: ช่างยังไม่ออก แท่งวิ่งถึงเวลาปัจจุบัน · เวลานอกช่วงขยายแกน", () => {
  const live = dayBar({ scheduledTime: "13:30", startTime: "13:42", endTime: null }, "14:20");
  assert.equal(live.live, true);
  assert.ok(live.end != null && live.start != null && live.end > live.start);
  const late = dayBar({ scheduledTime: "18:30", startTime: "19:00", endTime: "20:15" }, null);
  assert.equal(late.toHour, 21);
  assert.deepEqual(late.ticks.map((t) => t.label), ["08:00", "12:00", "16:00", "21:00"]);
  assert.ok((late.end ?? 0) <= 100);
  const noNow = dayBar({ scheduledTime: null, startTime: "13:42", endTime: null }, null);
  assert.equal(noNow.end, null);
  assert.equal(noNow.live, false);
});

test("ยังไม่ออกใบเบิกจ่าย: เฉพาะใบที่ปิดงานแล้วและมียอด", () => {
  assert.equal(needsExpense({ status: "completed", totalCost: 3510, expenseCount: 0 }), true);
  assert.equal(needsExpense({ status: "completed", totalCost: 3510, expenseCount: 1 }), false);
  assert.equal(needsExpense({ status: "completed", totalCost: 0, expenseCount: 0 }), false);
  assert.equal(needsExpense({ status: "cancelled", totalCost: 500, expenseCount: 0 }), false);
});
