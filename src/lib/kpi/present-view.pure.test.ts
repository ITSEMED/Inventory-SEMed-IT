import { test } from "node:test";
import assert from "node:assert/strict";
import type { KpiStatus } from "./compute";
import {
  axisMax, buildSlides, compareMetric, compareTypes, cumulative, donutArcs, matchReq, chartPeriods, countStatus, deltaVsPrev, pctChange, pctText, rulerMax, failStreak, formatMinutes, keepSlide, passRateByMonth, rankBy, teamRequests, workload,
  type PresentMetric, type PresentRequest,
} from "./present-view.pure";

const metric = (key: string, role: string, cells: Record<number, [KpiStatus, number | null]>, over: Partial<PresentMetric> = {}): PresentMetric => ({
  key, code: key.toUpperCase(), name: key, role, roleLabel: role, unit: "percent", direction: "higher", targetValue: 90, targetText: "≥90%",
  yearTarget: false, valueMode: "ratio", auto: false, hasRecords: false, indicator: null, inputs: [], totalText: "",
  periods: Object.entries(cells).map(([m, [status, value]]) => ({
    month: Number(m), label: `เดือน ${m}`, short: `ด.${m}`, status, value, valueText: value == null ? "—" : `${value}%`, inputs: {}, extras: [], note: null, recordCount: 0,
  })),
  ...over,
});

const req = (over: Partial<PresentRequest>): PresentRequest => ({
  no: "RQ-1", month: 9, streamCode: "it_support", streamName: "IT", programmer: false, department: "บัญชี", reporter: "ก", types: [], priority: "medium",
  priorityLabel: "ปานกลาง", status: "closed", statusLabel: "ปิดแล้ว", ackMin: 10, resMin: 60, ackSla: 120, resSla: 240, closedMonth: 9, rating: null, comment: null, summary: "", ...over,
});

const M = [
  metric("m2", "support", { 9: ["pass", 100], 10: ["pass", 95] }),
  metric("m4", "support", { 9: ["empty", null], 10: ["empty", null] }),
  metric("g3", "graphic", { 8: ["fail", 1], 9: ["fail", 0], 10: ["fail", 2] }, { unit: "count", targetValue: 5 }),
  metric("old", "support", { 1: ["pass", 100], 2: ["fail", 80] }),
];

test("สไลด์: ข้อที่ไม่ได้บังคับใช้ในเดือนนั้นไม่ขึ้น และตัวกรองสถานะตัดเฉพาะสไลด์ KPI", () => {
  const all = buildSlides({ metrics: M, requests: [], month: 9, team: "", status: "" });
  assert.deepEqual(all.filter((s) => s.type === "kpi").map((s) => s.title), ["m2", "m4", "g3"]);
  const fail = buildSlides({ metrics: M, requests: [], month: 9, team: "", status: "fail" });
  assert.deepEqual(fail.map((s) => s.type), ["cover", "summary", "kpi", "follow", "year", "end"]);
});

test("สไลด์สถิติ: ขึ้นเมื่อทีมนั้นมีคำร้องถึงเดือนที่เลือก · กราฟิกและเดือนก่อนมีคำร้องไม่ขึ้น", () => {
  const R = [req({ month: 9 })];
  const has = (month: number, team: string) => buildSlides({ metrics: M, requests: R, month, team, status: "" }).some((s) => s.type === "work");
  assert.deepEqual(has(9, ""), true);
  assert.deepEqual(has(10, "support"), true);
  assert.deepEqual(has(8, ""), false);
  assert.deepEqual(has(9, "graphic"), false);
  assert.deepEqual(has(9, "programmer"), false);
});

test("keepSlide: อยู่ข้อเดิมถ้ายังมี ไม่งั้นกลับหน้าสรุปเดือน", () => {
  const a = buildSlides({ metrics: M, requests: [], month: 9, team: "", status: "" });
  const b = buildSlides({ metrics: M, requests: [], month: 9, team: "graphic", status: "" });
  const kept = b[keepSlide(a.find((s) => s.type === "kpi" && s.key === "g3"), b)];
  assert.deepEqual([kept.type, kept.type === "kpi" ? kept.key : null], ["kpi", "g3"]);
  assert.deepEqual(keepSlide(a.find((s) => s.type === "kpi" && s.key === "m2"), b), 1);
  assert.deepEqual(b[keepSlide(a.find((s) => s.type === "year"), b)].type, "year");
});

test("นับสถานะของเดือน และทีมของคำร้อง", () => {
  assert.deepEqual(countStatus(M, 9), { pass: 1, fail: 1, empty: 1, noData: 0 });
  // สูตรอัตโนมัติที่ไม่มีผล = ไม่มีข้อมูล (นับรวมใน empty ด้วย เพราะตัวกรองสถานะใช้ empty ชุดเดียว)
  const auto = [...M, metric("p1", "programmer", { 9: ["empty", null] }, { auto: true })];
  assert.deepEqual(countStatus(auto, 9), { pass: 1, fail: 1, empty: 2, noData: 1 });
  const R = [req({ no: "a" }), req({ no: "b", programmer: true, streamCode: "his" })];
  assert.deepEqual(teamRequests(R, "support").map((r) => r.no), ["a"]);
  assert.deepEqual(teamRequests(R, "programmer").map((r) => r.no), ["b"]);
  assert.deepEqual(teamRequests(R, "graphic"), []);
  assert.equal((teamRequests(R, "")).length, 2);
});

test("เทียบเดือนก่อน: ดีขึ้น/แย่ลงคิดตามทิศของเป้า · ไม่มีค่าเดือนใดเดือนหนึ่ง = null", () => {
  assert.deepEqual(deltaVsPrev(M[0], 10), { diff: -5, good: false, prevShort: "ด.9" });
  assert.deepEqual(deltaVsPrev(M[2], 10), { diff: 2, good: true, prevShort: "ด.9" });
  assert.equal(deltaVsPrev(M[1], 10), null);
  assert.equal(deltaVsPrev(M[0], 9), null);
  const lower = metric("m3", "support", { 9: ["pass", 10], 10: ["pass", 25] }, { direction: "lower", unit: "minutes" });
  assert.deepEqual(deltaVsPrev(lower, 10)?.good, false);
});

test("ร้อยละที่เปลี่ยนจากเดือนก่อน: 4 → 12 = +200% · เดือนก่อน 0 หรือไม่มีค่า = null", () => {
  assert.equal(pctChange(12, 4), 200);
  assert.equal(pctChange(20, 25), -20);
  assert.equal(pctChange(7, 6), 16.7);
  assert.equal(pctChange(5, 5), 0);
  assert.equal(pctChange(3, 0), null);
  assert.equal(pctChange(null, 4), null);
  assert.equal(pctChange(4, null), null);
  assert.deepEqual([pctText(200), pctText(-20), pctText(0)], ["+200%", "−20%", "0%"]);
});

test("ไม่ถึงเป้าติดกัน และช่วงของกราฟ", () => {
  assert.deepEqual(failStreak(M[2], 10), 3);
  assert.deepEqual(failStreak(M[0], 10), 0);
  const year = metric("y", "support", Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, ["pass", 100] as [KpiStatus, number]])));
  assert.deepEqual(chartPeriods(year, 6, 3).map((p) => p.month), [4, 5, 6]);
  assert.equal((chartPeriods(year, 6, "all")).length, 8);
  assert.equal((chartPeriods(M[0], 9, 3)).length, 2); // ไม่เกิน 4 งวด แสดงครบเสมอ
});

test("แกนของกราฟ และข้อความเวลา", () => {
  assert.deepEqual([axisMax(0), axisMax(2), axisMax(5), axisMax(13), axisMax(41), axisMax(180), axisMax(900)], [4, 4, 8, 16, 50, 200, 1000]);
  assert.deepEqual([formatMinutes(null), formatMinutes(0.4), formatMinutes(44.6), formatMinutes(60), formatMinutes(102)], ["—", "ไม่ถึง 1 นาที", "45 นาที", "1 ชม.", "1 ชม. 42 นาที"]);
});

test("อันดับ ปริมาณงาน และ % ผ่านรายเดือน", () => {
  const R = [
    req({ no: "1", department: "บัญชี", types: ["Hardware", "Software"] }),
    req({ no: "2", department: "บัญชี", types: [] }),
    req({ no: "3", department: null, month: 9, closedMonth: 10 }),
    req({ no: "4", month: 10, closedMonth: null }),
  ];
  assert.deepEqual(rankBy(R, (r) => r.department), [["บัญชี", 3], ["ไม่ระบุ", 1]]);
  assert.deepEqual(rankBy(R, (r) => r.types), [["ไม่ระบุ", 3], ["Hardware", 1], ["Software", 1]]);
  const w = workload(R, 9);
  assert.deepEqual([w.incoming.length, w.closed.length, w.carried.length], [3, 2, 1]);
  assert.deepEqual(workload(R, 10).carried.map((r) => r.no), ["4"]);
  const t = passRateByMonth(M);
  // ฐาน = ข้อที่ตัดสินผลแล้ว (pass+fail) เหมือนหน้าสรุปเดือน — ข้อที่ยังไม่มีผลไม่ดึงร้อยละลง
  assert.deepEqual({ ...t[8], keys: undefined }, { month: 9, rate: 50, pass: 1, due: 2, empty: 1, keys: undefined });
  assert.equal(t[8].keys.length, 3);
  assert.equal(t[11].rate, null);
});

test("สไลด์ความพึงพอใจขึ้นเมื่อมีคะแนนอย่างน้อย 1 ใบ (สะสมถึงเดือนที่เลือก) ไม่งั้นซ่อน", () => {
  const types = (reqs: PresentRequest[], month = 9) => buildSlides({ metrics: [], requests: reqs, month, team: "", status: "" }).map((x) => x.type);
  assert.equal(types([req({ rating: null })]).includes("satisfaction"), false);
  assert.equal(types([req({ rating: null })]).includes("speed"), true);
  assert.equal(types([req({ rating: 4 })]).includes("satisfaction"), true);
  // คะแนนของเดือนหลังเดือนที่เลือกไม่นับ
  assert.equal(types([req({ no: "a", rating: null }), req({ no: "b", month: 10, rating: 5 })], 9).includes("satisfaction"), false);
});

test("ตัวกรองคำร้องร่วม: ค่าว่างตรงกับ ไม่ระบุ เหมือน rankBy · ประเภทหลายค่า", () => {
  const r = req({ department: null, types: ["Software", "Network"], reporter: "", priority: "high", streamCode: "his" });
  assert.equal(matchReq(r, { by: "d", key: "ไม่ระบุ", label: "" }), true);
  assert.equal(matchReq(r, { by: "t", key: "Network", label: "" }), true);
  assert.equal(matchReq(r, { by: "t", key: "Hardware", label: "" }), false);
  assert.equal(matchReq(req({ types: [] }), { by: "t", key: "ไม่ระบุ", label: "" }), true);
  assert.equal(matchReq(r, { by: "w", key: "ไม่ระบุ", label: "" }), true);
  assert.equal(matchReq(r, { by: "p", key: "high", label: "" }), true);
  assert.equal(matchReq(r, { by: "s", key: "crm", label: "" }), false);
});

test("โดนัท: ชิ้นต่อกันรอบวง ข้ามชิ้นที่เป็น 0 ชิ้นเดียวไม่เว้นช่อง", () => {
  const C = 2 * Math.PI * 50;
  const a = donutArcs([2, 0, 2]);
  assert.deepEqual(a.map((x) => x.i), [0, 2]);
  assert.equal(a[0].offset, 0);
  assert.ok(Math.abs(a[1].offset + C / 2) < 0.01);
  assert.ok(Math.abs(parseFloat(a[0].dash) - (C / 2 - 2)) < 0.01);
  assert.ok(Math.abs(parseFloat(donutArcs([5])[0].dash) - C) < 0.01);
  assert.deepEqual(donutArcs([0, 0]), []);
});

test("สไลด์เทียบเดือนก่อน: ขึ้นเมื่อเดือนก่อนมีของให้เทียบ · KPI ไม่ขึ้นเมื่อกรองสถานะ", () => {
  const types = (month: number, R: PresentRequest[]) => buildSlides({ metrics: M, requests: R, month, team: "", status: "" }).map((s) => s.type);
  assert.ok(types(10, [req({ month: 9 }), req({ month: 10 })]).includes("typesCompare"));
  assert.ok(!types(9, [req({ month: 9 })]).includes("typesCompare"));
  assert.ok(types(10, []).includes("kpiCompare"));
  assert.ok(!types(1, []).includes("kpiCompare"));
  assert.ok(!buildSlides({ metrics: M, requests: [], month: 10, team: "", status: "fail" }).some((s) => s.type === "kpiCompare"));
  const order = types(10, [req({ month: 9 })]);
  assert.equal(order.indexOf("typesCompare"), order.indexOf("types") + 1);
  assert.equal(order.indexOf("kpiCompare"), order.indexOf("follow") - 1);
});

test("compareMetric: ทิศของเป้า · ข้อใหม่ · ไม่มีค่า · เป้ารายปีสะสม", () => {
  assert.deepEqual(compareMetric(M[0], 10), { kind: "worse", diff: -5, now: 95, prev: 100 });
  assert.deepEqual(compareMetric(M[2], 10).kind, "better");
  assert.deepEqual(compareMetric(M[1], 10).kind, "na");
  assert.deepEqual(compareMetric(metric("x", "support", { 10: ["pass", 100] }), 10).kind, "new");
  const lower = metric("m3", "support", { 9: ["pass", 25], 10: ["pass", 10] }, { direction: "lower", unit: "minutes" });
  assert.deepEqual(compareMetric(lower, 10), { kind: "better", diff: -15, now: 10, prev: 25 });
  assert.equal(compareMetric(metric("s", "support", { 9: ["pass", 90], 10: ["pass", 90] }), 10).kind, "flat");
  const y = metric("y1", "support", { 8: ["annual_target", 1], 9: ["annual_target", 0], 10: ["annual_target", 2] }, { yearTarget: true, unit: "count", targetValue: 1 });
  assert.deepEqual(compareMetric(y, 10), { kind: "better", diff: 2, now: 3, prev: 1 });
  assert.deepEqual(compareMetric(y, 9), { kind: "flat", diff: 0, now: 1, prev: 1 });
  assert.equal(cumulative(y, 7), null);
});

test("rulerMax: ร้อยละ = 100 · จำนวน/นาทีเผื่อให้เป้าอยู่กลาง", () => {
  assert.equal(rulerMax(M[0], [100]), 100);
  assert.equal(rulerMax(M[2], [0, 6]), 12);
  assert.equal(rulerMax(metric("m3", "support", {}, { unit: "minutes", targetValue: 30 }), [10, 90]), 200);
});

test("compareTypes: นับต่อเดือน · ไม่ระบุอยู่ท้าย · แถวที่เป็น 0 ทั้งสองเดือนไม่แสดง", () => {
  const R = [
    req({ month: 9, types: ["Software", "Hardware"] }), req({ month: 10, types: ["Software"] }), req({ month: 10, types: [] }),
    req({ month: 10, types: ["ลืมรหัสผ่าน"] }), req({ month: 10, types: ["ลืมรหัสผ่าน"] }), req({ month: 5, types: ["Network"] }),
  ];
  const c = compareTypes(R, 10);
  assert.deepEqual(c.rows.map((r) => [r.key, r.prev, r.now]), [["ลืมรหัสผ่าน", 0, 2], ["Software", 1, 1], ["Hardware", 1, 0], ["ไม่ระบุ", 0, 1]]);
  assert.deepEqual([c.prev, c.now], [1, 4]);
  assert.equal(c.rows[1].months[8], 1);
  assert.equal(c.rows[1].months.length, 12);
});
