import { test } from "node:test";
import assert from "node:assert/strict";
import { eventTiming, buildAgenda, type AgendaInput } from "./calendar-agenda";

const NOW = new Date("2026-08-15T10:00:00");
const ev = (o: Partial<AgendaInput>): AgendaInput => ({
  key: "k", date: "2026-08-15", kind: "pm", label: "งาน", href: "/x", ...o,
});

// ── เลยกำหนด / วันนี้ / กำลังจะถึง ──────────────────────────────────────────
// ของเดิม PM ที่เลยมาแล้ววันที่ 3 กับที่นัดไว้วันที่ 28 หน้าตาเหมือนกันเป๊ะ

test("วันนี้ = today", () => {
  assert.equal(eventTiming(ev({ date: "2026-08-15" }), NOW), "today");
});

test("ผ่านมาแล้ว = overdue · ยังไม่ถึง = upcoming", () => {
  assert.equal(eventTiming(ev({ date: "2026-08-03" }), NOW), "overdue");
  assert.equal(eventTiming(ev({ date: "2026-08-28" }), NOW), "upcoming");
});

test("งานช่วงวันที่ยังไม่จบ ไม่ใช่เลยกำหนด — มันยังดำเนินอยู่", () => {
  assert.equal(eventTiming(ev({ date: "2026-08-10", endDate: "2026-08-20" }), NOW), "today");
});

test("งานช่วงวันที่จบไปแล้ว = เลยกำหนด", () => {
  assert.equal(eventTiming(ev({ date: "2026-08-01", endDate: "2026-08-05" }), NOW), "overdue");
});

test("เวลาระหว่างวันไม่ทำให้ผลเพี้ยน — เทียบเป็นวันเต็ม", () => {
  assert.equal(eventTiming(ev({ date: "2026-08-15" }), new Date("2026-08-15T23:59:00")), "today");
  assert.equal(eventTiming(ev({ date: "2026-08-15" }), new Date("2026-08-15T00:01:00")), "today");
});

// ── มุมมองรายการ ────────────────────────────────────────────────────────────

test("จัดกลุ่มตามวัน เรียงจากเก่าไปใหม่", () => {
  const g = buildAgenda([
    ev({ key: "c", date: "2026-08-20" }),
    ev({ key: "a", date: "2026-08-03" }),
    ev({ key: "b", date: "2026-08-15" }),
  ], NOW, 2026, 7);
  assert.deepEqual(g.map((d) => d.day), [3, 15, 20]);
  assert.deepEqual(g.map((d) => d.timing), ["overdue", "today", "upcoming"]);
});

test("หลายรายการในวันเดียวกันอยู่กลุ่มเดียวกัน", () => {
  const g = buildAgenda([ev({ key: "a" }), ev({ key: "b" })], NOW, 2026, 7);
  assert.equal(g.length, 1);
  assert.equal(g[0].items.length, 2);
});

test("งานช่วงหลายวันโผล่ครั้งเดียวในวันเริ่ม ไม่ใช่ซ้ำทุกวัน — รายการต้องอ่านไล่ได้ ไม่ใช่ท่วมจอ", () => {
  const g = buildAgenda([ev({ key: "loan", date: "2026-08-10", endDate: "2026-08-14" })], NOW, 2026, 7);
  assert.equal(g.length, 1);
  assert.equal(g[0].day, 10);
});

test("งานช่วงที่เริ่มเดือนก่อนแต่ยังคาบเดือนนี้ ต้องไม่หายไป", () => {
  const g = buildAgenda([ev({ key: "x", date: "2026-07-28", endDate: "2026-08-04" })], NOW, 2026, 7);
  assert.equal(g.length, 1);
  assert.equal(g[0].day, 1, "แสดงที่วันแรกของเดือนที่กำลังดู");
});

test("เดือนอื่นไม่ปน", () => {
  assert.equal(buildAgenda([ev({ date: "2026-09-02" })], NOW, 2026, 7).length, 0);
});

test("ไม่มีอะไรเลยต้องไม่พัง", () => {
  assert.deepEqual(buildAgenda([], NOW, 2026, 7), []);
});

test("วันที่ไม่ถูกต้องถูกข้าม ไม่ทำให้ทั้งปฏิทินพัง", () => {
  assert.deepEqual(buildAgenda([ev({ date: "ไม่ใช่วันที่" })], NOW, 2026, 7), []);
});
