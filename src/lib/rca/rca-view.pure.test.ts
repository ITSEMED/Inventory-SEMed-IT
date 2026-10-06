import { test } from "node:test";
import assert from "node:assert/strict";
import type { CapaStatus } from "@prisma/client";
import { assessCaseTransition } from "./rca.pure";
import {
  axisMarks, capaDueNote, capaRank, capaSegment, capaSummary, caseBlocker, caseChecklist, caseStage, daysBetweenKeys, groupActionsByCause,
  recurrenceAxisRange, repeatAxisRange, type CaseProgressInput,
} from "./rca-view.pure";

const TODAY = "2026-10-06";
const act = (status: CapaStatus, overdue = false) => ({ status, overdue });
const base = (o: Partial<CaseProgressInput>): CaseProgressInput => ({ status: "analyzing", hasRootCause: false, actions: [], closedDateKey: null, recurred: false, ...o });

test("จำนวนวันระหว่างวันที่ ข้ามเดือนและข้ามปี", () => {
  assert.equal(daysBetweenKeys("2026-10-06", "2026-10-06"), 0);
  assert.equal(daysBetweenKeys("2026-09-12", "2026-10-06"), 24);
  assert.equal(daysBetweenKeys("2025-12-31", "2026-01-01"), 1);
  assert.equal(daysBetweenKeys("2026-10-06", "2026-10-03"), -3);
});

test("ขั้นของเรื่อง: ปิดแล้วแยกเป็นเฝ้าดูกับพ้นช่วงเฝ้าดูตามจำนวนวัน", () => {
  assert.equal(caseStage({ status: "analyzing", closedDateKey: null }, TODAY, 90), "analyzing");
  assert.equal(caseStage({ status: "actioning", closedDateKey: null }, TODAY, 90), "actioning");
  assert.equal(caseStage({ status: "closed", closedDateKey: "2026-07-08" }, TODAY, 90), "watch"); // วันที่ 90 พอดี
  assert.equal(caseStage({ status: "closed", closedDateKey: "2026-07-07" }, TODAY, 90), "settled"); // วันที่ 91
  assert.equal(caseStage({ status: "closed", closedDateKey: null }, TODAY, 90), "watch");
  assert.equal(caseStage({ status: "cancelled", closedDateKey: null }, TODAY, 90), "cancelled");
});

test("ติดอยู่ที่อะไร: ขั้นวิเคราะห์", () => {
  assert.equal(caseBlocker(base({}), TODAY, 90).text, "ยังไม่ได้สรุปสาเหตุราก");
  assert.equal(caseBlocker(base({ hasRootCause: true }), TODAY, 90).text, "ยังไม่มีมาตรการ ต้องมีอย่างน้อย 1 ข้อ");
  const ready = caseBlocker(base({ hasRootCause: true, actions: [act("pending")] }), TODAY, 90);
  assert.deepEqual([ready.text, ready.ready], ["พร้อมยืนยันสาเหตุราก", true]);
});

test("ติดอยู่ที่อะไร: ขั้นดำเนินมาตรการ เรียงเกินกำหนด → ยังไม่เสร็จ → รอตรวจผล → พร้อมปิด", () => {
  const c = (actions: CaseProgressInput["actions"]) => caseBlocker(base({ status: "actioning", hasRootCause: true, actions }), TODAY, 90);
  assert.deepEqual([c([act("verified"), act("in_progress", true), act("done_pending_verify")]).text, c([act("in_progress", true)]).tone], ["มาตรการเกินกำหนด 1 ข้อ", "crit"]);
  assert.equal(c([act("verified"), act("pending"), act("in_progress"), act("done_pending_verify")]).text, "เหลือ 2 ข้อยังไม่เสร็จ");
  assert.equal(c([act("verified"), act("done_pending_verify")]).text, "รอตรวจผล 1 ข้อ");
  assert.deepEqual([c([act("verified"), act("verified")]).text, c([act("verified")]).ready], ["พร้อมปิดเรื่อง รอแอดมิน", true]);
  assert.equal(c([]).text, "ต้องมีมาตรการที่ตรวจผลแล้วอย่างน้อย 1 ข้อ");
});

test("ติดอยู่ที่อะไร: หลังปิดเรื่อง", () => {
  const closed = (closedDateKey: string, recurred = false) => caseBlocker(base({ status: "closed", closedDateKey, recurred }), TODAY, 90);
  assert.equal(closed("2026-09-12").text, "เฝ้าดูวันที่ 24 จาก 90");
  assert.equal(closed("2026-02-10").text, "ไม่เกิดซ้ำใน 90 วัน");
  assert.deepEqual([closed("2026-09-12", true).text, closed("2026-09-12", true).tone], ["เสียอีกครั้งหลังปิดเรื่อง", "crit"]);
  assert.equal(caseBlocker(base({ status: "cancelled" }), TODAY, 90).tone, "muted");
});

test("\"พร้อมไปขั้นถัดไป\" ตรงกับกติกาจริงของ assessCaseTransition", () => {
  const cases: { root: boolean; statuses: CapaStatus[] }[] = [
    { root: false, statuses: [] }, { root: true, statuses: [] }, { root: true, statuses: ["pending"] }, { root: true, statuses: ["cancelled"] }, { root: false, statuses: ["pending"] },
  ];
  for (const k of cases) {
    const ready = caseBlocker(base({ hasRootCause: k.root, actions: k.statuses.filter((s) => s !== "cancelled").map((s) => act(s)) }), TODAY, 90).ready;
    const allowed = assessCaseTransition({ from: "analyzing", to: "actioning", rootCause: k.root ? "x" : null, actionStatuses: k.statuses, isAdmin: false }) === null;
    assert.equal(ready, allowed, JSON.stringify(k));
  }
  const closing: CapaStatus[][] = [["verified"], ["verified", "cancelled"], ["verified", "pending"], ["cancelled"], ["done_pending_verify"], []];
  for (const statuses of closing) {
    const ready = caseBlocker(base({ status: "actioning", hasRootCause: true, actions: statuses.filter((s) => s !== "cancelled").map((s) => act(s)) }), TODAY, 90).ready;
    const allowed = assessCaseTransition({ from: "actioning", to: "closed", rootCause: "x", actionStatuses: statuses, isAdmin: true, closeSummary: "สรุป" }) === null;
    assert.equal(ready, allowed, JSON.stringify(statuses));
  }
});

test("รายการสิ่งที่ขั้นถัดไปต้องการ", () => {
  const a = caseChecklist({ status: "analyzing", hasRootCause: true, actionStatuses: ["cancelled"] });
  assert.deepEqual(a?.items.map((i) => i.ok), [true, false]); // มาตรการที่ยกเลิกไม่นับ
  const b = caseChecklist({ status: "actioning", hasRootCause: true, actionStatuses: ["verified", "in_progress", "cancelled"] });
  assert.equal(b?.heading, "จะปิดเรื่องได้เมื่อ");
  assert.deepEqual(b?.items.map((i) => i.ok), [false, true, false]);
  assert.equal(b?.items[0].note, "เหลืออีก 1 ข้อ");
  assert.equal(caseChecklist({ status: "closed", hasRootCause: true, actionStatuses: [] }), null);
});

test("แถบมาตรการและข้อความสรุป", () => {
  assert.deepEqual([act("verified"), act("done_pending_verify"), act("in_progress", true), act("in_progress"), act("pending")].map(capaSegment), ["verified", "await", "late", "doing", "todo"]);
  assert.deepEqual(capaSummary([act("verified"), act("pending", true), act("done_pending_verify")]).text, "เกินกำหนด 1 ข้อ");
  assert.deepEqual(capaSummary([act("verified"), act("done_pending_verify")]).text, "รอตรวจผล 1 ข้อ");
  assert.deepEqual(capaSummary([act("verified"), act("pending")]).text, "ตรวจผลแล้ว 1 จาก 2");
});

test("ลำดับมาตรการ: งานที่ต้องทำขึ้นก่อน และมาตรการของเรื่องที่ยังวิเคราะห์อยู่ไม่ถือว่าต้องทำ", () => {
  const r = (status: CapaStatus, overdue: boolean, caseStatus: "analyzing" | "actioning" | "closed") => capaRank({ status, overdue, caseStatus });
  assert.ok(r("in_progress", true, "actioning") < r("pending", false, "actioning"));
  assert.ok(r("pending", false, "actioning") < r("done_pending_verify", false, "actioning"));
  assert.ok(r("done_pending_verify", false, "actioning") < r("pending", false, "analyzing"));
  assert.ok(r("pending", false, "analyzing") < r("verified", false, "closed"));
});

test("ข้อความใต้วันกำหนดเสร็จ", () => {
  const n = (status: CapaStatus, dueDateKey: string, caseStatus: "analyzing" | "actioning" = "actioning") => capaDueNote({ status, dueDateKey, caseStatus }, TODAY);
  assert.deepEqual(n("in_progress", "2026-10-03"), { text: "เกินมา 3 วัน", late: true });
  assert.deepEqual(n("pending", "2026-10-06"), { text: "ครบกำหนดวันนี้", late: false });
  assert.deepEqual(n("pending", "2026-10-25"), { text: "อีก 19 วัน", late: false });
  assert.equal(n("verified", "2026-09-01"), null);
  assert.equal(n("pending", "2026-09-01", "analyzing"), null); // ยังไม่ยืนยันสาเหตุราก มาตรการยังไม่เริ่มนับ
});

test("แกนเวลา: วันที่ชิดกันรวมเป็นจุดเดียวพร้อมจำนวนครั้ง", () => {
  const { fromKey, toKey } = repeatAxisRange(TODAY, 180);
  assert.equal(fromKey, "2026-04-09");
  const marks = axisMarks(["2026-08-26", "2026-08-25"], fromKey, toKey);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].count, 2);
  assert.ok(marks[0].x > 70 && marks[0].x < 80);
  assert.deepEqual(axisMarks(["2026-05-12", "2026-07-30", "2026-09-22"], fromKey, toKey).map((m) => m.count), [1, 1, 1]);
  // วันที่นอกช่วงถูกดึงเข้าขอบ ไม่หลุดออกนอกแกน
  assert.deepEqual(axisMarks(["2026-01-01", "2027-01-01"], fromKey, toKey).map((m) => m.x), [0, 100]);
});

test("แกนเวลาของเรื่องที่เกิดซ้ำ: เริ่มที่วันปิด จบที่ครบช่วงเฝ้าดู", () => {
  assert.deepEqual(recurrenceAxisRange("2026-08-04", 90), { fromKey: "2026-08-04", toKey: "2026-11-02" });
});

test("สาเหตุ → มาตรการ: จัดกลุ่มตามสาเหตุ และหาสาเหตุที่ยังไม่มีมาตรการ", () => {
  const a = (id: number, addressesCause: string | null, status: CapaStatus = "pending") => ({ id, addressesCause, status });
  const { groups, uncovered } = groupActionsByCause(
    [a(1, "ฮาร์ดแวร์: อะแดปเตอร์เทียบ"), a(2, null), a(3, " ฮาร์ดแวร์: อะแดปเตอร์เทียบ "), a(4, "คน: เสียบชาร์จทิ้งไว้", "cancelled")],
    ["แบตร้อนสะสม", "ฮาร์ดแวร์: อะแดปเตอร์เทียบ", "คน: เสียบชาร์จทิ้งไว้", "แบตร้อนสะสม", " "],
  );
  assert.deepEqual(groups.map((g) => [g.cause, g.actions.map((x) => x.id)]), [["ฮาร์ดแวร์: อะแดปเตอร์เทียบ", [1, 3]], ["คน: เสียบชาร์จทิ้งไว้", [4]], [null, [2]]]);
  // มาตรการที่ยกเลิกไม่นับว่ารองรับสาเหตุ · สาเหตุซ้ำและค่าว่างถูกตัด
  assert.deepEqual(uncovered, ["แบตร้อนสะสม", "คน: เสียบชาร์จทิ้งไว้"]);
});
