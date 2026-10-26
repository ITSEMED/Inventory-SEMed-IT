import test from "node:test";
import assert from "node:assert/strict";
import { currentWaitStep, dayKeyDiff, toAccessListRow } from "./access-request-view";

type Step = Parameters<typeof toAccessListRow>[0]["steps"][number];

const step = (stepNo: number, over: Partial<Step> = {}): Step => ({
  stepNo, label: `ขั้น ${stepNo}`, decision: "pending", mode: "approve_reject", approverKind: "capability",
  printedName: null, decidedByName: null, note: null, ...over,
});

const base = (steps: Step[], over: Partial<Parameters<typeof toAccessListRow>[0]> = {}): Parameters<typeof toAccessListRow>[0] => ({
  id: 1, requestNo: "FM-IT-01-0-0001", kind: "grant", status: "pending", firstName: "สมชาย", lastName: "ใจดี",
  departmentName: "บัญชี", departmentId: 5, supervisorEmployeeId: null, createdAt: new Date("2026-10-05T01:00:00Z"), noticeIssuedAt: null,
  department: { name: "บัญชี" }, systems: [{ labelSnapshot: "HIS", option: { code: "his", isOther: false } }], steps, tasks: [],
  movedToRequestId: null, ...over,
});

test("toAccessListRow: ใบที่ย้ายไปเป็นคำร้อง IT ติดธง moved (สถานะยังเป็น cancelled)", () => {
  assert.equal(toAccessListRow(base([step(1)]), new Map(), new Map()).moved, false);
  const moved = toAccessListRow(base([step(1)], { status: "cancelled", movedToRequestId: 42 }), new Map(), new Map());
  assert.equal(moved.moved, true);
  assert.equal(moved.status, "cancelled");
  assert.equal(moved.current, null);
});

test("toAccessListRow: ชื่อคนที่รออยู่มาจาก waitNames ก่อนชื่อขั้น", () => {
  const r = toAccessListRow(base([step(1, { decision: "approved" }), step(2, { approverKind: "department_head" })]), new Map([[5, 77]]), new Map([[1, "จิรพงษ์ ยนแสง"]]));
  assert.equal(r.current?.stepNo, 2);
  assert.equal(r.current?.waitFor, "จิรพงษ์ ยนแสง");
  assert.equal(r.current?.headMissing, false);
});

test("toAccessListRow: ไม่มีชื่อให้ระบุ ใช้ชื่อขั้นแทน", () => {
  const r = toAccessListRow(base([step(1)]), new Map(), new Map());
  assert.equal(r.current?.waitFor, "ขั้น 1");
});

test("toAccessListRow: ขั้นหัวหน้าแผนกที่แผนกยังไม่มีหัวหน้า = headMissing · มีผู้บังคับบัญชาในใบ = ไม่ขาด", () => {
  const steps = [step(1, { approverKind: "department_head" })];
  assert.equal(toAccessListRow(base(steps), new Map([[5, null]]), new Map()).current?.headMissing, true);
  assert.equal(toAccessListRow(base(steps, { supervisorEmployeeId: 9 }), new Map([[5, null]]), new Map()).current?.headMissing, false);
});

test("toAccessListRow: ใบที่ไม่ได้รออนุมัติไม่มีขั้นปัจจุบัน และเก็บเหตุผลที่ไม่อนุมัติ", () => {
  const r = toAccessListRow(
    base([step(1, { decision: "approved" }), step(2, { decision: "rejected", decidedByName: "อรทัย", note: "ระบบที่ขอเกินความจำเป็น" })], { status: "rejected" }),
    new Map(), new Map(),
  );
  assert.equal(r.current, null);
  assert.deepEqual(r.rejected, { stepNo: 2, by: "อรทัย", note: "ระบบที่ขอเกินความจำเป็น" });
});

test("toAccessListRow: วันที่ยื่นคิดตามเวลาไทย (01:00Z = 08:00 วันเดียวกัน, 18:00Z = ข้ามเป็นวันถัดไป)", () => {
  assert.equal(toAccessListRow(base([step(1)]), new Map(), new Map()).createdKey, "2026-10-05");
  assert.equal(toAccessListRow(base([step(1)], { createdAt: new Date("2026-10-05T18:00:00Z") }), new Map(), new Map()).createdKey, "2026-10-06");
});

test("currentWaitStep: เฉพาะใบที่รออนุมัติ และเลือกขั้นที่ยังไม่ตัดสินใจขั้นแรก", () => {
  const steps = [step(2), step(1, { decision: "approved" })];
  assert.equal(currentWaitStep({ status: "pending", steps })?.stepNo, 2);
  assert.equal(currentWaitStep({ status: "provisioning", steps }), null);
  assert.equal(currentWaitStep({ status: "pending", steps: [step(1, { decision: "approved" })] }), null);
});

test("dayKeyDiff: ผลต่างเป็นวัน (a − b)", () => {
  assert.equal(dayKeyDiff("2026-10-05", "2026-09-28"), 7);
  assert.equal(dayKeyDiff("2026-09-28", "2026-10-05"), -7);
  assert.equal(dayKeyDiff("2026-10-05", "2026-10-05"), 0);
});
