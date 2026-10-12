import { test } from "node:test";
import assert from "node:assert/strict";
import type { KpiStatus } from "./compute";
import { buildKpiTodos, countKpiCells, kpiCode, periodsText, type KpiOverviewRow } from "./overview-view.pure";

const SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** สร้างแถวจากสตริง 12 ตัว: P ผ่าน · F ไม่ผ่าน · E ยังไม่กรอก · - ยังไม่ถึงงวด · . ไม่บังคับใช้ · L ผ่านและล็อกแล้ว */
function row(key: string, pattern: string, over: Partial<KpiOverviewRow> = {}): KpiOverviewRow {
  const map: Record<string, KpiStatus> = { P: "pass", L: "pass", F: "fail", E: "empty", "-": "future", ".": "not_effective" };
  return {
    id: 1, key, code: kpiCode(key), name: key, role: "support", cadence: "monthly", targetText: null, auto: false, retired: false,
    totalText: "—", yearStatus: null,
    cells: [...pattern].map((ch, i) => ({ month: i + 1, label: SHORT[i], short: SHORT[i], status: map[ch], effective: ch !== ".", locked: ch === "L", valueText: null })),
    ...over,
  };
}

test("kpiCode: ใช้ส่วนหน้าของคีย์ และชุดเดิมไม่มีรหัส", () => {
  assert.equal(kpiCode("m2_ticket_sla"), "M2");
  assert.equal(kpiCode("q1_backup"), "Q1");
  assert.equal(kpiCode("legacy_backup"), "เก่า");
});

test("buildKpiTodos: ไม่ถึงเป้าติดกัน 2 เดือนขึ้นไปเท่านั้น และงวดที่ยังไม่กรอกตัดสาย", () => {
  const todos = buildKpiTodos([row("g3_x", "........FF--"), row("m9_x", "........FEF-"), row("m8_x", "........PF--")]);
  assert.deepEqual(todos.map((t) => [t.code, t.kind, t.periods]), [
    ["G3", "fail_streak", ["ก.ย.", "ต.ค."]],
    ["M9", "empty", ["ต.ค."]],
  ]);
});

test("buildKpiTodos: ชุดปัจจุบันขึ้นก่อนชุดที่สิ้นสุดแล้ว และไม่ถึงเป้าขึ้นก่อนยังไม่กรอก", () => {
  const todos = buildKpiTodos([
    row("legacy_a", "EEEEEEEE....", { retired: true }),
    row("legacy_b", "FFF.........", { retired: true }),
    row("m4_x", "........EE--"),
    row("g3_x", "........FF--"),
  ]);
  assert.deepEqual(todos.map((t) => `${t.key}:${t.kind}`), ["g3_x:fail_streak", "m4_x:empty", "legacy_b:fail_streak", "legacy_a:empty"]);
});

test("buildKpiTodos: งวดที่ไม่บังคับใช้และงวดอนาคตไม่นับ · รายไตรมาสไม่มีสายไม่ถึงเป้า", () => {
  assert.deepEqual(buildKpiTodos([row("m2_x", "........PP--")]), []);
  const q = row("q9_x", "FFE.", { cadence: "quarterly" });
  assert.deepEqual(buildKpiTodos([q]).map((t) => t.kind), ["empty"]);
});

test("countKpiCells: นับเฉพาะงวดที่บังคับใช้ และนับงวดที่ล็อกแยก", () => {
  assert.deepEqual(countKpiCells([row("m2_x", "........LP--"), row("legacy_a", "FFE.........")]), { pass: 2, fail: 2, empty: 1, locked: 1 });
});

test("periodsText: ไม่เกิน 3 งวดไล่ชื่อ มากกว่านั้นบอกจำนวนกับช่วง", () => {
  assert.equal(periodsText(["ก.ย.", "ต.ค."]), "ก.ย., ต.ค.");
  assert.equal(periodsText(["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย."]), "4 งวด (ม.ค.–เม.ย.)");
});
