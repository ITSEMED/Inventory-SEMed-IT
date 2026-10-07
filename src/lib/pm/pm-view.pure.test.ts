import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetState, cellOf, FY_MONTH_LABELS, shortDate, daysBetweenKeys, dueText, fiscalYearKeys, fyMonthIndex, fyPct, groupFindings, groupSpots, inFiscalYear, matchQueue, roundMark,
  summarizeCoverage, type OpenTask,
} from "./pm-view.pure";

const TODAY = "2027-02-12";
const open = (o: Partial<OpenTask> & { id: number }): OpenTask => ({ status: "pending", dueKey: TODAY, place: "ชั้น 1", assignedToName: null, batchNo: null, answered: 0, total: 7, ...o });

test("สถานะของเครื่อง: ตรวจแล้วดูผลรายข้อ ยังไม่ตรวจดูว่าเลยกำหนดหรือยัง", () => {
  assert.equal(cellOf({ status: "done", failed: false, dueKey: "2027-01-01" }, TODAY), "ok");
  assert.equal(cellOf({ status: "done", failed: true, dueKey: "2027-01-01" }, TODAY), "bad");
  assert.equal(cellOf({ status: "in_progress", failed: false, dueKey: "2027-01-01" }, TODAY), "live");
  assert.equal(cellOf({ status: "pending", failed: false, dueKey: "2027-02-11" }, TODAY), "late");
  // ถึงกำหนดวันนี้ยังไม่นับว่าเลย
  assert.equal(cellOf({ status: "pending", failed: false, dueKey: TODAY }, TODAY), "plan");
});

test("ปีงบ 2570 = 1 ต.ค. 2569 ถึง 30 ก.ย. 2570 และเดือนแรกคือ ต.ค.", () => {
  assert.deepEqual(fiscalYearKeys(2570), { startKey: "2026-10-01", endKey: "2027-09-30" });
  assert.deepEqual([inFiscalYear("2026-09-30", 2570), inFiscalYear("2026-10-01", 2570), inFiscalYear("2027-09-30", 2570), inFiscalYear("2027-10-01", 2570)], [false, true, true, false]);
  assert.deepEqual(["2026-10-07", "2026-12-31", "2027-01-01", "2027-09-30", "2026-09-30"].map((k) => fyMonthIndex(k, 2570)), [0, 2, 3, 11, -1]);
});

test("ตำแหน่งบนแกนปีงบ: ต้นปี 0 กลางปีราวครึ่ง นอกปีถูกดันชิดขอบ", () => {
  assert.equal(fyPct("2026-10-01", 2570), 0);
  assert.ok(Math.abs(fyPct("2027-04-01", 2570) - 49.86) < 0.1);
  assert.equal(fyPct("2026-01-01", 2570), 0);
  assert.equal(fyPct("2028-01-01", 2570), 100);
});

test("ข้อความกำหนดของงานที่ยังไม่ปิด", () => {
  assert.deepEqual(dueText(open({ id: 1, dueKey: "2027-02-02" }), TODAY), { tone: "crit", text: "เลยกำหนด 10 วัน" });
  assert.deepEqual(dueText(open({ id: 1 }), TODAY), { tone: "warn", text: "ถึงกำหนดวันนี้" });
  assert.deepEqual(dueText(open({ id: 1, dueKey: "2027-02-19" }), TODAY), { tone: "warn", text: "อีก 7 วัน" });
  assert.deepEqual(dueText(open({ id: 1, dueKey: "2027-02-20" }), TODAY), { tone: "muted", text: "อีก 8 วัน" });
  // ตรวจค้างไว้บอกความคืบหน้า แม้เลยกำหนดแล้ว
  assert.deepEqual(dueText(open({ id: 1, status: "in_progress", dueKey: "2027-02-01", answered: 3 }), TODAY), { tone: "info", text: "ตรวจค้างไว้ 3 จาก 7 ข้อ" });
  assert.equal(daysBetweenKeys("2026-12-31", "2027-01-01"), 1);
  assert.deepEqual([shortDate("2027-01-20"), shortDate("2026-10-07"), FY_MONTH_LABELS[0], FY_MONTH_LABELS[11]], ["20 ม.ค. 70", "7 ต.ค. 69", "ต.ค.", "ก.ย."]);
});

test("ตัวกรองคิว: เลยกำหนด ภายใน 7 วัน ตรวจค้างไว้ ของฉัน", () => {
  const late = open({ id: 1, dueKey: "2027-02-01" }), soon = open({ id: 2, dueKey: "2027-02-19" }), far = open({ id: 3, dueKey: "2027-03-30", assignedToName: "ก" }), live = open({ id: 4, status: "in_progress", dueKey: "2027-02-01" });
  const ids = (f: Parameters<typeof matchQueue>[1], me: string | null = null) => [late, soon, far, live].filter((t) => matchQueue(t, f, TODAY, me)).map((t) => t.id);
  assert.deepEqual(ids("all"), [1, 2, 3, 4]);
  assert.deepEqual(ids("late"), [1, 4]);
  assert.deepEqual(ids("soon"), [2]);
  assert.deepEqual(ids("live"), [4]);
  assert.deepEqual(ids("mine", "ก"), [3]);
  // ไม่รู้ว่าผู้ใช้คือใคร = ไม่มีงานของฉัน (ไม่ใช่งานที่ไม่มีผู้รับผิดชอบทั้งหมด)
  assert.deepEqual(ids("mine", null), []);
});

test("จุดเดินตรวจ: จุดที่เลยกำหนดมากสุดขึ้นก่อน แล้วตามกำหนดใกล้สุด", () => {
  const spots = groupSpots([
    open({ id: 1, place: "ชั้น 2", dueKey: "2027-02-24" }),
    open({ id: 2, place: "ชั้น 4", dueKey: "2027-01-20" }), open({ id: 3, place: "ชั้น 4", dueKey: "2027-01-20", status: "in_progress" }),
    open({ id: 4, place: "ชั้น 1", dueKey: "2027-02-10" }), open({ id: 5, place: "ชั้น 1", dueKey: "2027-02-10" }), open({ id: 6, place: "ชั้น 1", dueKey: "2027-02-10" }),
    open({ id: 7, place: "ชั้น 5", dueKey: "2027-02-16" }),
  ], TODAY);
  assert.deepEqual(spots.map((s) => [s.place, s.tasks.length, s.late]), [["ชั้น 1", 3, 3], ["ชั้น 4", 2, 2], ["ชั้น 5", 1, 0], ["ชั้น 2", 1, 0]]);
  assert.deepEqual(spots.map((s) => [s.tone, s.note]), [["crit", "เลยกำหนด 3 เครื่อง"], ["crit", "เลยกำหนด 2 เครื่อง · ตรวจค้างไว้ 1"], ["warn", "ถึงกำหนดในอีก 4 วัน"], ["muted", "ถึงกำหนดในอีก 12 วัน"]]);
  assert.deepEqual(groupSpots([], TODAY), []);
});

test("สถานะของเครื่องในปีงบ: ตรวจแล้วชนะแผนที่ยังไม่ทำ และใบที่ปิดล่าสุดชนะใบเก่า", () => {
  const t = (status: OpenTask["status"], failed: boolean, dueKey: string, doneKey: string | null = null) => ({ status, failed, dueKey, doneKey });
  assert.equal(assetState([], TODAY), "none");
  assert.equal(assetState([t("pending", false, "2027-03-01")], TODAY), "plan");
  assert.equal(assetState([t("pending", false, "2027-01-01"), t("in_progress", false, "2027-03-01")], TODAY), "live");
  assert.equal(assetState([t("pending", false, "2027-03-01"), t("done", false, "2026-11-01", "2026-11-02")], TODAY), "ok");
  // ตรวจรายเดือน: เดือนก่อนผ่าน เดือนนี้ไม่ผ่าน → ไม่ผ่าน
  assert.equal(assetState([t("done", false, "2027-01-05", "2027-01-06"), t("done", true, "2027-02-05", "2027-02-06")], TODAY), "bad");
  assert.equal(assetState([t("done", true, "2027-01-05", "2027-01-06"), t("done", false, "2027-02-05", "2027-02-06")], TODAY), "ok");
});

test("ความครอบคลุมของปีงบ: รวมทั้งหมดและแยกแผนก แผนกที่ยังไม่มีแผนมากสุดขึ้นก่อน", () => {
  const a = (deptId: number | null, deptName: string | null, state: Parameters<typeof summarizeCoverage>[0][number]["state"]) => ({ deptId, deptName, state });
  const c = summarizeCoverage([a(1, "ทะเบียน", "ok"), a(1, "ทะเบียน", "bad"), a(1, "ทะเบียน", "late"), a(2, "การตลาด", "none"), a(2, "การตลาด", "none"), a(2, "การตลาด", "plan"), a(null, null, "none"), a(3, "บัญชี", "live")]);
  assert.deepEqual([c.total, c.done, c.bad, c.wait, c.late, c.none], [8, 2, 1, 3, 1, 3]);
  assert.deepEqual(c.depts.map((d) => [d.name, d.total, d.done, d.none]), [["การตลาด", 3, 0, 2], ["ไม่ระบุแผนก", 1, 0, 1], ["ทะเบียน", 3, 2, 0], ["บัญชี", 1, 0, 0]]);
  // ทุกเครื่องอยู่ในช่องใดช่องหนึ่งพอดี
  assert.equal(c.done + c.wait + c.none, c.total);
});

test("สิ่งที่การตรวจพบ: นับเครื่องต่อข้อ ข้อเดียวกันในงานเดียวไม่นับซ้ำ", () => {
  const f = groupFindings([
    { failLabels: ["ตรวจสอบ Hardware"], ticketNo: "RP-1" }, { failLabels: ["ตรวจสอบ Hardware", "สำรองข้อมูล"], ticketNo: null },
    { failLabels: ["สำรองข้อมูล", "สำรองข้อมูล"], ticketNo: null }, { failLabels: [], ticketNo: null },
  ]);
  assert.deepEqual(f, [{ label: "ตรวจสอบ Hardware", count: 2, withTicket: 1 }, { label: "สำรองข้อมูล", count: 2, withTicket: 0 }]);
});

test("รอบ PM บนแกนปีงบ: ครบแล้ว / เลยกำหนด / กำลังตรวจ / ยังไม่ถึงกำหนด", () => {
  const m = (cells: Parameters<typeof roundMark>[0], due: string) => { const r = roundMark(cells, due, TODAY); return [r.done, r.total, r.tone, r.note, r.overdue]; };
  assert.deepEqual(m(["ok", "ok"], "2026-11-18"), [2, 2, "ok", "ครบแล้ว ผ่านทุกเครื่อง", false]);
  assert.deepEqual(m(["ok", "bad"], "2026-11-18"), [2, 2, "crit", "ครบแล้ว · ไม่ผ่าน 1", false]);
  assert.deepEqual(m(["ok", "live", "late", "late"], "2027-01-20"), [1, 4, "crit", "เลยกำหนด 2 เครื่อง", true]);
  // เลยวันกำหนดของรอบแล้ว แต่เครื่องที่เหลือตรวจค้างไว้ทั้งหมด
  assert.deepEqual(m(["ok", "live"], "2027-02-05"), [1, 2, "info", "กำลังตรวจ", true]);
  assert.deepEqual(m(["plan", "plan"], "2027-02-24"), [0, 2, "muted", "อีก 12 วัน", false]);
  assert.deepEqual(m([], "2027-02-24"), [0, 0, "muted", "อีก 12 วัน", false]);
});
