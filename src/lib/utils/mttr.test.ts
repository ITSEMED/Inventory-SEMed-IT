import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMttrReport, type MttrTicketInput } from "./mttr";

const d = (s: string) => new Date(s);
const t = (o: Partial<MttrTicketInput>): MttrTicketInput => ({
  groupKey: "v1", groupLabel: "ร้าน A", createdAt: d("2026-07-01"), returnedDate: d("2026-07-03"), ...o,
});

test("MTTR: นับวันจากวันเปิดใบถึงวันรับคืน", () => {
  const r = buildMttrReport([t({ createdAt: d("2026-07-01"), returnedDate: d("2026-07-05") })]);
  assert.equal(r.overall.mean, 4);
  assert.equal(r.overall.median, 4);
  assert.equal(r.overall.count, 1);
});

test("MTTR: ต้องมี median คู่กับ mean — ใบเดียวที่ค้าง 6 เดือนทำลายค่าเฉลี่ยหมด", () => {
  const rows = [
    t({ returnedDate: d("2026-07-02") }), // 1
    t({ returnedDate: d("2026-07-03") }), // 2
    t({ returnedDate: d("2026-07-04") }), // 3
    t({ returnedDate: d("2026-12-28") }), // 180
  ];
  const r = buildMttrReport(rows);
  assert.equal(r.overall.median, 2.5, "median ต้องไม่ถูกลากด้วยใบเดียว");
  assert.ok((r.overall.mean ?? 0) > 40, "mean ถูกลากจริง — นี่คือเหตุผลที่ต้องมีทั้งคู่");
});

test("MTTR: median ของจำนวนคี่ = ค่ากลาง", () => {
  const r = buildMttrReport([
    t({ returnedDate: d("2026-07-02") }), t({ returnedDate: d("2026-07-04") }), t({ returnedDate: d("2026-07-11") }),
  ]);
  assert.equal(r.overall.median, 3);
});

test("MTTR: ใบที่ยังไม่คืนไม่เข้าค่าเฉลี่ย แต่ต้องนับให้เห็น", () => {
  const r = buildMttrReport([t({ returnedDate: null }), t({ returnedDate: d("2026-07-03") })]);
  assert.equal(r.overall.count, 1);
  assert.equal(r.excluded.notReturned, 1);
});

test("MTTR: ใบที่วันคืนก่อนวันเปิด (คีย์ผิด) ต้องถูกตัด และแสดงจำนวนที่ตัด ไม่ใช่หายเงียบ", () => {
  const r = buildMttrReport([t({ createdAt: d("2026-07-10"), returnedDate: d("2026-07-01") })]);
  assert.equal(r.overall.count, 0);
  assert.equal(r.excluded.negative, 1);
  assert.equal(r.excluded.total, 1);
});

test("MTTR: แยกตามกลุ่ม เรียงจากช้าที่สุดก่อน (ตัวที่ต้องคุยด้วยอยู่บนสุด)", () => {
  const r = buildMttrReport([
    t({ groupKey: "a", groupLabel: "ร้าน A", returnedDate: d("2026-07-02") }),  // 1
    t({ groupKey: "b", groupLabel: "ร้าน B", returnedDate: d("2026-07-11") }),  // 10
  ]);
  assert.deepEqual(r.groups.map((g) => g.label), ["ร้าน B", "ร้าน A"]);
  assert.equal(r.groups[0].mean, 10);
});

test("MTTR: กลุ่มที่ไม่มีใบคำนวณได้เลย ไม่โผล่ในตาราง (ไม่มีอะไรให้เปรียบเทียบ)", () => {
  const r = buildMttrReport([t({ groupKey: "z", groupLabel: "ร้าน Z", returnedDate: null })]);
  assert.equal(r.groups.length, 0);
});

test("MTTR: ไม่มีข้อมูลเลยต้องไม่พัง และคืน null ไม่ใช่ 0 (0 วันแปลว่าซ่อมเสร็จทันที)", () => {
  const r = buildMttrReport([]);
  assert.equal(r.overall.mean, null);
  assert.equal(r.overall.median, null);
  assert.equal(r.overall.count, 0);
});

test("MTTR: p90 บอกหางยาว — ใบที่แย่ที่สุด 10% ใช้เวลาเท่าไหร่", () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    t({ returnedDate: new Date(d("2026-07-01").getTime() + (i + 1) * 86400000) }));
  const r = buildMttrReport(rows);
  // 1..10 วัน · p90 แบบ interpolate = 1 + 9×0.9
  assert.equal(r.overall.p90, 9.1);
});
