import test from "node:test";
import assert from "node:assert/strict";
import { activityProgress, projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel, monthlyTrend, type ActivityInput } from "./budget-project-progress";
import { slotOf } from "./utils/project-weeks";

const YEAR = 2026;
/** 20 ส.ค. 2026 = ส.ค. W3 (slot 30) — ตรงกับวันที่ในภาพต้นแบบ */
const NOW = new Date(2026, 7, 20);

function act(over: Partial<ActivityInput> = {}): ActivityInput {
  return { id: 1, name: "กิจกรรม", startDate: "2026-01-05", targetDate: "2026-02-27", actualSlots: [], ...over };
}

// ── ระดับกิจกรรม ────────────────────────────────────────────────────────────

test("แผน 5 ม.ค.–27 ก.พ. = 8 สัปดาห์ (ม.ค. W1 – ก.พ. W4)", () => {
  const r = activityProgress(act(), YEAR, NOW);
  assert.equal(r.plannedCount, 8);
  assert.deepEqual(r.planSlots, [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("ทำครบตามแผน → 100% ตามแผน และนับว่าเสร็จ", () => {
  const r = activityProgress(act({ actualSlots: [0, 1, 2, 3, 4, 5, 6, 7] }), YEAR, NOW);
  assert.equal(r.resultPct, 100);
  assert.equal(r.planPct, 100, "ก.พ. ผ่านไปแล้ว ณ 20 ส.ค.");
  assert.equal(r.variancePct, 0);
  assert.equal(r.tone, "on-track");
  assert.equal(r.complete, true);
  assert.equal(r.missedCount, 0);
  assert.equal(r.needsReview, false);
});

test("ทำได้ครึ่งเดียวทั้งที่เลยกำหนดมาแล้ว → ต่ำกว่าแผน + มีสัปดาห์ที่พลาด", () => {
  const r = activityProgress(act({ actualSlots: [0, 1, 2, 3] }), YEAR, NOW);
  assert.equal(r.resultPct, 50);
  assert.equal(r.planPct, 100);
  assert.equal(r.delayPct, 50);
  assert.equal(r.tone, "behind");
  assert.equal(r.complete, false);
  assert.equal(r.missedCount, 4);
});

test("ยังไม่ถึงกำหนด และยังไม่ได้ทำ → ยังไม่เริ่ม ไม่ใช่ล่าช้า", () => {
  const r = activityProgress(act({ startDate: "2026-11-02", targetDate: "2026-12-25" }), YEAR, NOW);
  assert.equal(r.planPct, 0);
  assert.equal(r.resultPct, 0);
  assert.equal(r.tone, "not-started");
  assert.equal(r.needsReview, false, "ยังไม่ถึงกำหนดต้องไม่ติดธงส้ม");
});

test("นับแบบผ่อน: ทำนอกแผนก็นับ → %Result เกิน 100 ได้ และ %Delay เป็น 0", () => {
  // แผน 8 สัปดาห์ แต่ระบายจริง 10 สัปดาห์ (2 สัปดาห์อยู่นอกแผน)
  const r = activityProgress(act({ actualSlots: [0, 1, 2, 3, 4, 5, 6, 7, 20, 21] }), YEAR, NOW);
  assert.equal(r.actualCount, 10);
  assert.equal(r.offPlanCount, 2);
  assert.equal(r.resultPct, 125);
  assert.equal(r.delayPct, 0, "ทำเกินแผนแล้วต้องไม่มี delay");
  assert.equal(r.tone, "ahead");
});

test("ธงส้ม (ก): เลยกำหนดแล้วแต่ยังไม่บันทึกผลจริงเลย", () => {
  const r = activityProgress(act({ actualSlots: [] }), YEAR, NOW);
  assert.equal(r.needsReview, true);
  assert.match(r.reviewReason!, /ยังไม่บันทึกผลจริง/);
});

test("ธงส้ม (ข): มีผลจริงอยู่นอกช่วงแผน — กันไม่ให้ %Result สวยแบบหลอกตา", () => {
  const r = activityProgress(act({ actualSlots: [20, 21] }), YEAR, NOW);
  assert.equal(r.offPlanCount, 2);
  assert.equal(r.needsReview, true);
  assert.match(r.reviewReason!, /นอกช่วงที่วางแผนไว้/);
});

test("ธงส้มติดได้ทั้งสองเหตุผลพร้อมกัน", () => {
  // ไม่มีผลจริงในแผนเลย แต่มีนอกแผน → เข้าเงื่อนไข (ข) อย่างเดียว เพราะ actualCount ไม่เป็นศูนย์
  const both = activityProgress(act({ actualSlots: [20] }), YEAR, NOW);
  assert.equal(both.needsReview, true);
  assert.equal(both.onPlanDoneCount, 0);
});

test("ไม่มีวันที่ = ไม่มีแผน → ไม่หารด้วยศูนย์", () => {
  const r = activityProgress(act({ startDate: null, targetDate: null }), YEAR, NOW);
  assert.equal(r.plannedCount, 0);
  assert.equal(r.resultPct, 0);
  assert.equal(r.planPct, 0);
  assert.equal(r.tone, "no-plan");
  assert.ok(Number.isFinite(r.bar.pct));
});

test("ผลจริงซ้ำช่องเดิมไม่ถูกนับซ้ำ", () => {
  const r = activityProgress(act({ actualSlots: [0, 0, 1, 1, 1] }), YEAR, NOW);
  assert.equal(r.actualCount, 2);
});

test("กิจกรรมข้ามปีถูกตัดเข้ากรอบปีที่ดู พร้อมธง overflow", () => {
  const r = activityProgress(act({ startDate: "2025-11-01", targetDate: "2026-01-20" }), YEAR, NOW);
  assert.equal(r.planSlots[0], 0, "ต้องเริ่มนับที่ ม.ค. W1");
  assert.equal(r.overflowBefore, true);
});

// ── ระดับโครงการ ───────────────────────────────────────────────────────────

test("รวมกิจกรรม: ถ่วงน้ำหนักตามจำนวนสัปดาห์ ไม่ใช่เฉลี่ยเปอร์เซ็นต์ดิบ", () => {
  const p = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 0, yearCe: YEAR, now: NOW,
    activities: [
      // 8 สัปดาห์ ทำครบ
      act({ id: 1, actualSlots: [0, 1, 2, 3, 4, 5, 6, 7] }),
      // 4 สัปดาห์ ไม่ทำเลย (มี.ค. W1 – มี.ค. W4)
      act({ id: 2, startDate: "2026-03-01", targetDate: "2026-03-31", actualSlots: [] }),
    ],
  });
  assert.equal(p.plannedCount, 12);
  assert.equal(p.actualCount, 8);
  assert.equal(p.resultPct, 67, "8/12 = 67% ไม่ใช่ (100+0)/2 = 50%");
  assert.equal(p.activitiesTotal, 2);
  assert.equal(p.activitiesDone, 1);
  assert.equal(p.needsReviewCount, 1);
});

test("โครงการไม่มีกิจกรรม → ตกกลับไปใช้ progress กรอกมือ (ข้อมูลเดิมต้องไม่พัง)", () => {
  const p = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 60, activities: [], yearCe: YEAR, now: NOW,
  });
  assert.equal(p.usesManual, true);
  assert.equal(p.resultPct, 60, "ต้องเป็นเลขที่ผู้ใช้กรอกเป๊ะ ๆ");
  assert.equal(p.activitiesTotal, 0);
  assert.ok(p.planPct > 0, "ยังต้องมี %แผน จากช่วงเวลาของโครงการเอง");
});

test("โครงการไม่มีกิจกรรม: progress ที่กรอกเกินขอบถูกบีบเข้า 0–100", () => {
  const hi = projectProgress({ startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 250, activities: [], yearCe: YEAR, now: NOW });
  const lo = projectProgress({ startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: -5, activities: [], yearCe: YEAR, now: NOW });
  assert.equal(hi.resultPct, 100);
  assert.equal(lo.resultPct, 0);
});

test("ปีที่ผ่านไปแล้ว → ถือว่าทั้งปีเลยกำหนด ไม่ใช่ %แผน = 0", () => {
  const past = projectProgress({
    startDate: "2025-01-01", endDate: "2025-06-30", manualProgress: 40, activities: [], yearCe: 2025, now: NOW,
  });
  assert.equal(past.planPct, 100, "แผนปีเก่าต้องนับว่าครบกำหนดหมดแล้ว");
  assert.equal(past.tone, "behind");
});

test("ปีอนาคต → ยังไม่มีอะไรถึงกำหนด", () => {
  const future = projectProgress({
    startDate: "2027-01-01", endDate: "2027-06-30", manualProgress: 0, activities: [], yearCe: 2027, now: NOW,
  });
  assert.equal(future.planPct, 0);
  assert.equal(future.tone, "not-started");
});

// ── ภาพรวมทั้งปี ────────────────────────────────────────────────────────────

test("portfolio: ให้ทั้งค่าเฉลี่ยและค่าถ่วงน้ำหนัก (คนละหน้าใช้คนละตัว)", () => {
  const big = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 0, yearCe: YEAR, now: NOW,
    activities: [act({ id: 1, startDate: "2026-01-01", targetDate: "2026-06-30", actualSlots: [0, 1, 2, 3] })],
  });
  const small = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 0, yearCe: YEAR, now: NOW,
    activities: [act({ id: 2, startDate: "2026-01-01", targetDate: "2026-01-31", actualSlots: [0, 1, 2, 3] })],
  });
  const port = portfolioProgress([big, small]);
  assert.equal(port.projectCount, 2);
  assert.equal(port.totalPlanned, 24 + 4);
  assert.equal(port.totalActual, 8);
  // ตรึงค่าจริงไว้ ไม่ใช่แค่ assert ว่า "ไม่เท่ากัน" ซึ่งจับ regression ของสูตรรวมไม่ได้เลย
  assert.equal(port.avgResultPct, 59, "เฉลี่ย (17+100)/2 = 58.5 → ปัดขึ้น 59");
  assert.equal(port.weightedResultPct, 29, "ถ่วงน้ำหนัก 8/28");
});

test("portfolio: variance ของเฉลี่ยกับถ่วงน้ำหนักต้องแยกกัน (กันเอาไปแปะข้างตัวเลขผิดชุด)", () => {
  const big = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 0, yearCe: YEAR, now: NOW,
    activities: [act({ id: 1, startDate: "2026-01-01", targetDate: "2026-06-30", actualSlots: [0, 1, 2, 3] })],
  });
  const small = projectProgress({
    startDate: "2026-01-01", endDate: "2026-12-31", manualProgress: 0, yearCe: YEAR, now: NOW,
    activities: [act({ id: 2, startDate: "2026-01-01", targetDate: "2026-01-31", actualSlots: [0, 1, 2, 3] })],
  });
  const port = portfolioProgress([big, small]);
  assert.equal(port.variancePct, port.avgResultPct - port.avgPlanPct);
  assert.equal(port.weightedVariancePct, port.weightedResultPct - port.weightedPlanPct);
  assert.notEqual(port.variancePct, port.weightedVariancePct, "ถ้าเท่ากันเสมอแสดงว่าสูตรผูกกันผิด");
});

test("portfolio ว่าง → ไม่หารด้วยศูนย์", () => {
  const port = portfolioProgress([]);
  assert.equal(port.projectCount, 0);
  assert.equal(port.avgResultPct, 0);
  assert.equal(port.weightedResultPct, 0);
});

// ── ป้ายข้อความ ─────────────────────────────────────────────────────────────

test("varianceLabel: ทุก % ต้องมีคำเทียบแผนกำกับ", () => {
  assert.equal(varianceLabel("on-track", 0), "ตามแผน");
  assert.equal(varianceLabel("behind", -15), "ต่ำกว่าแผน 15%");
  assert.equal(varianceLabel("ahead", 8), "เร็วกว่าแผน 8%");
  assert.equal(varianceLabel("not-started", 0), "ยังไม่เริ่ม");
  assert.equal(varianceLabel("no-plan", 0), "ยังไม่ได้วางแผน");
});

test("slotOf ใช้ร่วมกันได้ระหว่างสองโมดูล (กัน import พัง)", () => {
  assert.equal(slotOf(7, 2), 30);
});

// ── กราฟ Trend รายเดือน ─────────────────────────────────────────────────────

test("monthlyTrend: คืน 12 จุดเสมอ และเป็นค่าสะสมที่ไม่ลดลง", () => {
  const t = monthlyTrend([act({ actualSlots: [0, 1, 2, 3] })], YEAR);
  assert.equal(t.length, 12);
  for (let i = 1; i < 12; i++) {
    assert.ok(t[i].planPct >= t[i - 1].planPct, `planPct เดือน ${i} ต้องไม่ลดลง`);
    assert.ok(t[i].actualPct >= t[i - 1].actualPct, `actualPct เดือน ${i} ต้องไม่ลดลง`);
  }
});

test("monthlyTrend: แผน 8 สัปดาห์ ม.ค.–ก.พ. → สิ้น ม.ค. ได้ 50% สิ้น ก.พ. ครบ 100%", () => {
  const t = monthlyTrend([act({ actualSlots: [] })], YEAR);
  assert.equal(t[0].planPct, 50, "ม.ค. มี 4 จาก 8 สัปดาห์");
  assert.equal(t[1].planPct, 100);
  assert.equal(t[11].planPct, 100, "เส้นแผนต้องวิ่งจนจบปี ไม่ตัดที่วันนี้");
  assert.equal(t[0].actualPct, 0);
});

test("monthlyTrend: ทำจริงครึ่งเดียว เส้นผลจริงต้องต่ำกว่าเส้นแผน", () => {
  const t = monthlyTrend([act({ actualSlots: [0, 1, 2, 3] })], YEAR);
  assert.equal(t[1].planPct, 100);
  assert.equal(t[1].actualPct, 50);
});

test("monthlyTrend: ทำนอกแผนทำให้เกิน 100% ได้ (สอดคล้องกับกติกาแบบผ่อน)", () => {
  const t = monthlyTrend([act({ actualSlots: [0, 1, 2, 3, 4, 5, 6, 7, 20, 21] })], YEAR);
  assert.equal(t[11].actualPct, 125);
});

test("monthlyTrend: ไม่มีแผนเลย → ไม่หารด้วยศูนย์", () => {
  const t = monthlyTrend([act({ startDate: null, targetDate: null })], YEAR);
  assert.equal(t.length, 12);
  assert.ok(t.every((x) => x.planPct === 0 && x.actualPct === 0));
});

// ── projectTimelineRuns: แท่งไทม์ไลน์ระดับโครงการ — ใช้ร่วมทั้งบนจอ (ProjectsGanttClient) และ
// PDF (buildBudgetProjectPortfolioSpec, wayfinder #43) ต้องได้ runs ชุดเดียวกันไม่ว่าเรียกจากไหน ──

test("projectTimelineRuns: usesManual (ยังไม่มีกิจกรรม) → plan จากช่วงเวลาโครงการเอง, actual ว่าง", () => {
  const progress = projectProgress({ startDate: "2026-01-05", endDate: "2026-02-27", manualProgress: 50, activities: [], yearCe: YEAR, now: NOW });
  assert.equal(progress.usesManual, true);
  const t = projectTimelineRuns({ startDate: "2026-01-05", endDate: "2026-02-27", progress, yearCe: YEAR });
  assert.deepEqual(t.planRuns, [{ start: 0, end: 7 }]);
  assert.deepEqual(t.actualRuns, []);
});

test("projectTimelineRuns: มีกิจกรรม → รวม planSlots/actualSlots ของทุกกิจกรรมเป็น run เดียวถ้าติดกัน", () => {
  const activities = [
    act({ id: 1, startDate: "2026-01-05", targetDate: "2026-01-14", actualSlots: [0, 1] }), // slot 0-1
    act({ id: 2, startDate: "2026-01-15", targetDate: "2026-01-21", actualSlots: [] }), // slot 2 — ติดกับกิจกรรมแรก
  ];
  const progress = projectProgress({ startDate: "2026-01-05", endDate: "2026-01-21", manualProgress: 0, activities, yearCe: YEAR, now: NOW });
  assert.equal(progress.usesManual, false);
  const t = projectTimelineRuns({ startDate: "2026-01-05", endDate: "2026-01-21", progress, yearCe: YEAR });
  assert.deepEqual(t.planRuns, [{ start: 0, end: 2 }], "แผนของ 2 กิจกรรมติดกันสนิท ต้องรวมเป็นแท่งเดียว");
  assert.deepEqual(t.actualRuns, [{ start: 0, end: 1 }]);
});

test("projectTimelineRuns: กิจกรรมมีผลจริงไม่ต่อเนื่องกัน → แยกเป็นหลาย run", () => {
  const activities = [act({ id: 1, startDate: "2026-01-05", targetDate: "2026-03-25", actualSlots: [0, 1, 4, 5] })];
  const progress = projectProgress({ startDate: "2026-01-05", endDate: "2026-03-25", manualProgress: 0, activities, yearCe: YEAR, now: NOW });
  const t = projectTimelineRuns({ startDate: "2026-01-05", endDate: "2026-03-25", progress, yearCe: YEAR });
  assert.deepEqual(t.actualRuns, [{ start: 0, end: 1 }, { start: 4, end: 5 }]);
});
