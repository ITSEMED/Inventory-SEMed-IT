import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTime, timeToMinutes, validateRound, roundDurationMinutes,
  formatDuration, totalOnSiteMinutes, sortRounds,
} from "./visit-round";

// ── รูปแบบเวลา ───────────────────────────────────────────────────────────────

test("normalizeTime: เติมศูนย์หน้าให้เอง — คนพิมพ์ 9:05 ต้องใช้ได้", () => {
  assert.equal(normalizeTime("9:05"), "09:05");
  assert.equal(normalizeTime("09:05"), "09:05");
  assert.equal(normalizeTime(" 23:59 "), "23:59");
});

test("normalizeTime: ค่าที่ใช้ไม่ได้ → null ไม่เก็บขยะลง DB", () => {
  assert.equal(normalizeTime(""), null);
  assert.equal(normalizeTime(null), null);
  assert.equal(normalizeTime("24:00"), null, "ไม่มีเวลา 24:00");
  assert.equal(normalizeTime("09:60"), null);
  assert.equal(normalizeTime("9.05"), null);
  assert.equal(normalizeTime("บ่ายโมง"), null);
});

test("timeToMinutes: นับจากเที่ยงคืน", () => {
  assert.equal(timeToMinutes("00:00"), 0);
  assert.equal(timeToMinutes("09:30"), 570);
  assert.equal(timeToMinutes("23:59"), 1439);
  assert.equal(timeToMinutes("เละ"), null);
});

// ── กฎการบันทึกรอบ ──────────────────────────────────────────────────────────

const ok = { visitDate: "2026-08-05", outcome: "done" as const };

test("รอบที่จบงานแล้ว ไม่ต้องกรอกเวลาหรือชื่อช่างก็บันทึกได้", () => {
  assert.equal(validateRound(ok), null);
});

test("ไม่มีวันที่ = บันทึกไม่ได้", () => {
  assert.match(validateRound({ ...ok, visitDate: "" })!, /วันที่ช่างเข้า/);
  assert.match(validateRound({ ...ok, visitDate: "ไม่ใช่วัน" })!, /ไม่ถูกต้อง/);
});

test("เวลาผิดรูปแบบต้องบอกว่าช่องไหน", () => {
  assert.match(validateRound({ ...ok, scheduledTime: "9.30" })!, /เวลานัด/);
  assert.match(validateRound({ ...ok, startTime: "25:00" })!, /เวลาเข้า/);
  assert.match(validateRound({ ...ok, startTime: "09:00", endTime: "aa" })!, /เวลาออก/);
});

test("เวลาออกก่อนเวลาเข้า = กรอกสลับช่อง ต้องเตือน", () => {
  assert.match(validateRound({ ...ok, startTime: "17:00", endTime: "10:00" })!, /ไม่ก่อนเวลาเข้า/);
  assert.equal(validateRound({ ...ok, startTime: "10:00", endTime: "10:00" }), null, "เข้า-ออกเวลาเดียวกันได้ (แวะดูแป๊บเดียว)");
});

test("กรอกเวลาออกอย่างเดียวไม่ได้ — ไม่รู้ว่าอยู่หน้างานนานแค่ไหน", () => {
  assert.match(validateRound({ ...ok, endTime: "17:00" })!, /เวลาเข้า/);
});

test("รอบที่ยังไม่จบต้องบอกเหตุผล ไม่งั้นเดือนหน้าไม่มีใครจำได้ว่าค้างเพราะอะไร", () => {
  assert.match(validateRound({ ...ok, outcome: "hold" })!, /ค้างเพราะอะไร/);
  assert.equal(validateRound({ ...ok, outcome: "hold", holdReason: "parts" }), null);
});

test("เลือก 'อื่นๆ' แล้วต้องพิมพ์อธิบาย ไม่งั้นเท่ากับไม่ได้ระบุเหตุผล", () => {
  assert.match(validateRound({ ...ok, outcome: "hold", holdReason: "other" })!, /พิมพ์อธิบาย/);
  assert.match(validateRound({ ...ok, outcome: "hold", holdReason: "other", holdNote: "   " })!, /พิมพ์อธิบาย/);
  assert.equal(validateRound({ ...ok, outcome: "hold", holdReason: "other", holdNote: "ลูกค้าไม่อยู่" }), null);
});

// ── ระยะเวลาหน้างาน ─────────────────────────────────────────────────────────

test("roundDurationMinutes: ต้องมีทั้งเข้าและออก ไม่งั้น null ห้ามเดา", () => {
  assert.equal(roundDurationMinutes({ startTime: "09:00", endTime: "12:20" }), 200);
  assert.equal(roundDurationMinutes({ startTime: "09:00" }), null);
  assert.equal(roundDurationMinutes({ endTime: "12:00" }), null);
  assert.equal(roundDurationMinutes({}), null);
});

test("formatDuration: อ่านเป็นภาษาคน", () => {
  assert.equal(formatDuration(200), "3 ชม. 20 น.");
  assert.equal(formatDuration(180), "3 ชม.");
  assert.equal(formatDuration(45), "45 น.");
  assert.equal(formatDuration(null), null);
});

test("totalOnSiteMinutes: รอบที่ไม่ได้กรอกเวลาถูกข้าม ไม่ทำให้ผลรวมพัง", () => {
  assert.equal(totalOnSiteMinutes([
    { startTime: "09:00", endTime: "12:00" },  // 180
    { startTime: "10:00" },                     // ไม่นับ
    { startTime: "10:00", endTime: "17:00" },  // 420
  ]), 600);
  assert.equal(totalOnSiteMinutes([{ startTime: "10:00" }]), null, "ไม่มีรอบไหนกรอกครบ = ไม่มีข้อมูล ไม่ใช่ 0");
  assert.equal(totalOnSiteMinutes([]), null);
});

// ── ลำดับรอบ ────────────────────────────────────────────────────────────────

test("sortRounds: เรียงตามวัน แล้วตามเวลานัดภายในวัน", () => {
  const sorted = sortRounds([
    { id: 3, visitDate: "2026-08-05", scheduledTime: "13:00" },
    { id: 1, visitDate: "2026-08-03", scheduledTime: "09:00" },
    { id: 2, visitDate: "2026-08-05", scheduledTime: "09:00" },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), [1, 2, 3]);
});

test("sortRounds: รอบที่ไม่ระบุเวลาไปท้ายวัน ไม่ใช่ขึ้นก่อน", () => {
  const sorted = sortRounds([
    { id: 1, visitDate: "2026-08-05" },
    { id: 2, visitDate: "2026-08-05", scheduledTime: "14:00" },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), [2, 1]);
});

test("sortRounds: ไม่มีเวลานัดให้ใช้เวลาเข้าจริงแทน", () => {
  const sorted = sortRounds([
    { id: 1, visitDate: "2026-08-05", startTime: "16:00" },
    { id: 2, visitDate: "2026-08-05", startTime: "08:00" },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), [2, 1]);
});

test("sortRounds: ไม่แตะ array เดิม", () => {
  const input = [{ id: 2, visitDate: "2026-08-05" }, { id: 1, visitDate: "2026-08-01" }];
  sortRounds(input);
  assert.deepEqual(input.map((r) => r.id), [2, 1]);
});
