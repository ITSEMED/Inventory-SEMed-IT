import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actionsToCancelWithCase, appendDueHistory, assessActionDraft, assessActionTransition, assessCaseTransition,
  findRecurrenceAfterClose, findRepeatFailureAssets, isAwaitingVerify, isCapaOverdue, isSelfVerified,
  listCauses, normalizeFishbone, normalizeWhys, parseRcaSettings, shiftDateKey, DEFAULT_FISHBONE_CATEGORIES,
} from "./rca.pure";
import { formatRcaNo, nextRcaNo, parseRcaSeq, thaiYearBE } from "./rca-no";

// ── เลขที่เรื่อง ───────────────────────────────────────────────────────────────
test("rca-no: format/parse/next — หา max รวมเลขที่ข้ามไปแล้ว (แถวที่ลบยังจองเลข)", () => {
  assert.equal(formatRcaNo(2569, 7), "RCA-2569-0007");
  assert.equal(parseRcaSeq("RCA-2569-0012", 2569), 12);
  assert.equal(parseRcaSeq("RCA-2568-0012", 2569), null);
  assert.equal(nextRcaNo([], 2569), "RCA-2569-0001");
  assert.equal(nextRcaNo(["RCA-2569-0001", "RCA-2569-0005", "RCA-2568-0099"], 2569), "RCA-2569-0006");
});

test("thaiYearBE: 00:00-07:00 วันที่ 1 ม.ค. ไทย (ยังเป็น 31 ธ.ค. UTC) ต้องได้ปีใหม่", () => {
  assert.equal(thaiYearBE(new Date("2026-12-31T18:00:00Z")), 2570);
  assert.equal(thaiYearBE(new Date("2026-12-31T16:59:00Z")), 2569);
});

// ── validator Json ─────────────────────────────────────────────────────────────
test("normalizeWhys: ทิ้งขั้นว่าง จำกัดจำนวน ตัดความยาว ไม่เชื่อชนิดข้อมูล", () => {
  const w = normalizeWhys([{ question: " ทำไม? ", answer: "ไฟตก" }, { question: "", answer: "" }, null, 5, { question: "a", answer: "b" }]);
  assert.deepEqual(w, [{ question: "ทำไม?", answer: "ไฟตก" }, { question: "a", answer: "b" }]);
  assert.equal(normalizeWhys(Array.from({ length: 30 }, (_, i) => ({ question: `q${i}`, answer: "a" }))).length, 10);
  assert.deepEqual(normalizeWhys("x"), []);
});

test("normalizeFishbone: เก็บชื่อหมวดตามที่ส่ง ตัดสาเหตุว่าง จำกัดจำนวน", () => {
  const f = normalizeFishbone({ "คน": [" พลาด ", "", "ไม่ได้อบรม"], "ฮาร์ดแวร์": "ไม่ใช่ array", " ": ["x"] });
  assert.deepEqual(f, { "คน": ["พลาด", "ไม่ได้อบรม"], "ฮาร์ดแวร์": [] });
  assert.deepEqual(normalizeFishbone([1, 2]), {});
  const big = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`h${i}`, ["a"]]));
  assert.equal(Object.keys(normalizeFishbone(big)).length, 12);
});

test("listCauses: รวมคำตอบ 5 Why กับสาเหตุก้างปลา", () => {
  assert.deepEqual(listCauses([{ question: "ทำไม", answer: "ไฟตก" }], { "คน": ["พลาด"] }), ["ไฟตก", "คน: พลาด"]);
});

// ── เปลี่ยนสถานะเรื่อง ─────────────────────────────────────────────────────────
const base = { rootCause: "แบตเสื่อม", actionStatuses: ["pending"] as never[], isAdmin: false };

test("case: ยืนยันสาเหตุราก ต้องมี rootCause + มาตรการที่ไม่ถูกยกเลิก ≥1", () => {
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "actioning", rootCause: " " })!, /สาเหตุราก/);
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "actioning", actionStatuses: [] })!, /มาตรการ/);
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "actioning", actionStatuses: ["cancelled"] })!, /มาตรการ/);
  assert.equal(assessCaseTransition({ ...base, from: "analyzing", to: "actioning" }), null);
});

test("case: ถอยขั้น/เปิดซ้ำ/ยกเลิก ต้องมีเหตุผล", () => {
  assert.match(assessCaseTransition({ ...base, from: "actioning", to: "analyzing" })!, /เหตุผล/);
  assert.equal(assessCaseTransition({ ...base, from: "actioning", to: "analyzing", reason: "สาเหตุผิด" }), null);
  assert.match(assessCaseTransition({ ...base, from: "closed", to: "actioning", isAdmin: true })!, /เหตุผล/);
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "cancelled" })!, /เหตุผล/);
  assert.equal(assessCaseTransition({ ...base, from: "cancelled", to: "analyzing", reason: "ยกเลิกผิด" }), null);
});

test("case: ปิดเรื่อง — เฉพาะแอดมิน · ทุกมาตรการ verified/cancelled · ≥1 verified · ต้องมีสรุป", () => {
  const ok = { ...base, from: "actioning" as const, to: "closed" as const, isAdmin: true, closeSummary: "แก้แล้ว", actionStatuses: ["verified", "cancelled"] as never[] };
  assert.equal(assessCaseTransition(ok), null);
  assert.match(assessCaseTransition({ ...ok, isAdmin: false })!, /แอดมิน/);
  assert.match(assessCaseTransition({ ...ok, actionStatuses: ["verified", "in_progress"] as never[] })!, /ไม่จบ 1 ข้อ/);
  assert.match(assessCaseTransition({ ...ok, actionStatuses: ["cancelled", "cancelled"] as never[] })!, /ตรวจผลแล้วอย่างน้อย 1/);
  assert.match(assessCaseTransition({ ...ok, closeSummary: " " })!, /สรุป/);
  // done_pending_verify ยังไม่ใช่ settled
  assert.match(assessCaseTransition({ ...ok, actionStatuses: ["verified", "done_pending_verify"] as never[] })!, /ไม่จบ/);
});

test("case: เส้นทางที่ไม่อนุญาต (ปิดตรงจากวิเคราะห์, closed→analyzing)", () => {
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "closed", isAdmin: true })!, /ไม่ได้/);
  assert.match(assessCaseTransition({ ...base, from: "closed", to: "analyzing", reason: "x" })!, /ไม่ได้/);
  assert.match(assessCaseTransition({ ...base, from: "analyzing", to: "analyzing" })!, /ปัจจุบัน/);
});

test("actionsToCancelWithCase: ยกเลิกเรื่อง → ยกเลิกมาตรการที่ยังไม่จบ (verified คงไว้)", () => {
  assert.deepEqual(actionsToCancelWithCase([
    { id: 1, status: "pending" }, { id: 2, status: "verified" }, { id: 3, status: "cancelled" }, { id: 4, status: "done_pending_verify" },
  ]), [1, 4]);
});

// ── เปลี่ยนสถานะมาตรการ ───────────────────────────────────────────────────────
const act = { kind: "corrective" as const, todayKey: "2026-10-02", caseStatus: "actioning" as const };

test("action: ทำเสร็จ ต้องมีหลักฐาน (หมายเหตุหรือไฟล์แนบ)", () => {
  assert.match(assessActionTransition({ ...act, from: "in_progress", to: "done_pending_verify" })!, /หลักฐาน/);
  assert.equal(assessActionTransition({ ...act, from: "in_progress", to: "done_pending_verify", evidenceNote: "เปลี่ยนแบตแล้ว" }), null);
  assert.equal(assessActionTransition({ ...act, from: "in_progress", to: "done_pending_verify", attachmentCount: 2 }), null);
});

test("action: ตรวจผล — corrective ต้องมีหมายเหตุ · preventive ต้องมีเกณฑ์ · ก่อนวันตรวจต้องอธิบาย", () => {
  assert.match(assessActionTransition({ ...act, from: "done_pending_verify", to: "verified" })!, /หมายเหตุ/);
  assert.equal(assessActionTransition({ ...act, from: "done_pending_verify", to: "verified", note: "ไม่เสียซ้ำ" }), null);
  const prev = { ...act, kind: "preventive" as const, from: "done_pending_verify" as const, to: "verified" as const };
  assert.match(assessActionTransition({ ...prev, note: "ok" })!, /เกณฑ์/);
  assert.match(assessActionTransition({ ...prev, note: undefined, successCriteria: "ไม่เสียซ้ำ 90 วัน", verifyAfterDateKey: "2026-12-31" })!, /หมายเหตุ/);
  assert.equal(assessActionTransition({ ...prev, note: "ลองตรวจก่อน", successCriteria: "ไม่เสียซ้ำ 90 วัน", verifyAfterDateKey: "2026-12-31" }), null);
  assert.equal(assessActionTransition({ ...prev, note: "ok", successCriteria: "x", verifyAfterDateKey: "2026-10-02" }), null);
  // ตรวจก่อนวันที่กำหนด + มีหมายเหตุ = ผ่าน (ต้องอธิบาย ไม่ได้ห้าม)
  assert.equal(assessActionTransition({ ...prev, note: "ลูกค้าเร่ง", successCriteria: "x", verifyAfterDateKey: "2026-12-31" }), null);
});

test("action: ตรวจผลไม่ผ่าน/ยกเลิก/เปิดทบทวน ต้องมีเหตุผล · เรื่องปิดแล้วแก้ไม่ได้", () => {
  assert.match(assessActionTransition({ ...act, from: "done_pending_verify", to: "in_progress" })!, /ไม่ผ่าน/);
  assert.equal(assessActionTransition({ ...act, from: "done_pending_verify", to: "in_progress", note: "ยังเสียซ้ำ" }), null);
  assert.match(assessActionTransition({ ...act, from: "pending", to: "cancelled" })!, /เหตุผล/);
  assert.match(assessActionTransition({ ...act, from: "verified", to: "in_progress" })!, /ทบทวน/);
  assert.match(assessActionTransition({ ...act, from: "pending", to: "in_progress", caseStatus: "closed" })!, /เปิดเรื่องซ้ำ/);
  assert.match(assessActionTransition({ ...act, from: "pending", to: "verified" })!, /ไม่ได้/);
});

test("actionDraft: preventive ต้องมีเกณฑ์ + วันตรวจผลไม่ก่อนกำหนดเสร็จ", () => {
  const d = { kind: "corrective" as const, title: "เปลี่ยนแบต", ownerEmail: "a@x", dueDateKey: "2026-11-01" };
  assert.equal(assessActionDraft(d), null);
  assert.match(assessActionDraft({ ...d, title: " " })!, /ชื่อ/);
  assert.match(assessActionDraft({ ...d, dueDateKey: null })!, /กำหนดเสร็จ/);
  const p = { ...d, kind: "preventive" as const };
  assert.match(assessActionDraft(p)!, /เกณฑ์/);
  assert.match(assessActionDraft({ ...p, successCriteria: "x" })!, /วันที่ตรวจผล/);
  assert.match(assessActionDraft({ ...p, successCriteria: "x", verifyAfterDateKey: "2026-10-01" })!, /ไม่ก่อน/);
  assert.equal(assessActionDraft({ ...p, successCriteria: "x", verifyAfterDateKey: "2027-01-31" }), null);
});

test("overdue/awaiting/self-verified", () => {
  assert.equal(isCapaOverdue({ status: "in_progress", dueDateKey: "2026-10-01" }, "2026-10-02"), true);
  assert.equal(isCapaOverdue({ status: "in_progress", dueDateKey: "2026-10-02" }, "2026-10-02"), false); // วันนี้ยังไม่เกิน
  assert.equal(isCapaOverdue({ status: "done_pending_verify", dueDateKey: "2026-01-01" }, "2026-10-02"), false);
  assert.equal(isCapaOverdue({ status: "verified", dueDateKey: "2026-01-01" }, "2026-10-02"), false);
  assert.equal(isAwaitingVerify({ status: "done_pending_verify" }), true);
  assert.equal(isSelfVerified({ ownerEmail: "A@x.com", verifiedByEmail: "a@x.com" }), true);
  assert.equal(isSelfVerified({ ownerEmail: "a@x.com", verifiedByEmail: null }), false);
});

test("appendDueHistory: เลื่อนจริงถึงเพิ่ม · ไม่เปลี่ยน = ไม่เพิ่ม · ไม่แก้ของเดิม", () => {
  const h0 = [{ from: "a", to: "b", byEmail: "x", at: "t" }];
  const h1 = appendDueHistory(h0, { from: "2026-10-10", to: "2026-10-20", byEmail: "y", at: "t2" });
  assert.equal(h1.length, 2);
  assert.equal(h0.length, 1);
  assert.equal(appendDueHistory(h1, { from: "2026-10-20", to: "2026-10-20", byEmail: "y", at: "t3" }).length, 2);
  assert.deepEqual(appendDueHistory(null, { from: "a", to: "b", byEmail: "y", at: "t" }).length, 1);
});

// ── ควรทำ RCA / เกิดซ้ำ ───────────────────────────────────────────────────────
test("findRepeatFailureAssets: ≥2 ครั้งใน 180 วัน · ข้ามเครื่องที่มี RCA เปิดอยู่ · เรียงบ่อยสุดก่อน", () => {
  const ev = [
    { assetId: 1, dateKey: "2026-09-01", ticketNo: "RP-1" }, { assetId: 1, dateKey: "2026-06-01", ticketNo: "RP-2" },
    { assetId: 2, dateKey: "2026-09-10", ticketNo: "RP-3" }, // ครั้งเดียว
    { assetId: 3, dateKey: "2026-09-01", ticketNo: "RP-4" }, { assetId: 3, dateKey: "2026-08-01", ticketNo: "RP-5" }, { assetId: 3, dateKey: "2026-07-01", ticketNo: "RP-6" },
    { assetId: 4, dateKey: "2025-01-01", ticketNo: "RP-7" }, { assetId: 4, dateKey: "2025-02-01", ticketNo: "RP-8" }, // เก่าเกิน 180 วัน
    { assetId: 5, dateKey: "2026-09-01", ticketNo: "RP-9" }, { assetId: 5, dateKey: "2026-09-02", ticketNo: "RP-10" }, // มี RCA เปิดอยู่
  ];
  const r = findRepeatFailureAssets(ev, { todayKey: "2026-10-02", minCount: 2, windowDays: 180, assetsWithOpenCase: new Set([5]) });
  assert.deepEqual(r.map((x) => [x.assetId, x.count, x.lastTicketNo]), [[3, 3, "RP-4"], [1, 2, "RP-1"]]);
});

test("findRecurrenceAfterClose: ใบซ่อมใหม่หลังวันปิด ภายในช่วงเฝ้าระวัง", () => {
  const closed = [{ caseId: 10, assetId: 1, closedDateKey: "2026-08-01" }, { caseId: 11, assetId: 2, closedDateKey: "2026-01-01" }];
  const ev = [
    { assetId: 1, dateKey: "2026-08-20", ticketNo: "RP-A" }, // ในช่วง 90 วัน
    { assetId: 1, dateKey: "2026-07-20", ticketNo: "RP-B" }, // ก่อนปิด
    { assetId: 2, dateKey: "2026-09-01", ticketNo: "RP-C" }, // พ้นช่วงเฝ้าระวัง
  ];
  assert.deepEqual(findRecurrenceAfterClose(closed, ev, { watchDays: 90, todayKey: "2026-10-02" }), [{ caseId: 10, assetId: 1, ticketNo: "RP-A", dateKey: "2026-08-20" }]);
});

test("shiftDateKey ข้ามเดือน/ปี", () => {
  assert.equal(shiftDateKey("2026-10-02", -180), "2026-04-05");
  assert.equal(shiftDateKey("2026-12-31", 1), "2027-01-01");
});

// ── ตั้งค่า ───────────────────────────────────────────────────────────────────
test("parseRcaSettings: ค่าพัง = default · clamp · หมวดซ้ำตัดทิ้ง", () => {
  assert.deepEqual(parseRcaSettings("not json").fishboneCategories, DEFAULT_FISHBONE_CATEGORIES);
  assert.deepEqual(parseRcaSettings(null).repeatMinCount, 2);
  const s = parseRcaSettings(JSON.stringify({ fishboneCategories: ["ก", "ก", " ", "ข"], repeatMinCount: 1, repeatWindowDays: 99999, recurrenceWatchDays: "45" }));
  assert.deepEqual(s.fishboneCategories, ["ก", "ข"]);
  assert.equal(s.repeatMinCount, 2);
  assert.equal(s.repeatWindowDays, 730);
  assert.equal(s.recurrenceWatchDays, 45);
  assert.deepEqual(parseRcaSettings({ fishboneCategories: [] }).fishboneCategories, DEFAULT_FISHBONE_CATEGORIES);
});
