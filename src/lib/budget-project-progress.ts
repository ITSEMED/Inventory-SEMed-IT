import { planSlots, elapsedThroughSlot, groupRuns, type WeekRun } from "./utils/project-weeks";
import { splitBar } from "./loan-progress";

/**
 * ตัวเลขความคืบหน้าของโมดูลโครงการ — pure ไม่มี React/Prisma เพื่อเขียนเทสได้
 *
 * ── นิยาม (ตกลงกับผู้ใช้ 2569-08-21) ──
 * เลือกนับแบบ "ผ่อน": สัปดาห์ที่ทำจริงนอกช่วงแผน **ก็นับเป็นผลงาน** ผลคือ %Result เกิน 100% ได้
 * และสูตรของต้นแบบที่ว่า `%Result + %Delay = 100%` ใช้ไม่ได้อีกต่อไป จึงนิยามใหม่ทั้งชุด:
 *
 *   %Result = สัปดาห์ที่ทำจริงทั้งหมด ÷ สัปดาห์ตามแผนทั้งหมด        (เกิน 100 ได้)
 *   %Plan   = สัปดาห์ตามแผนที่ผ่านมาแล้ว ÷ สัปดาห์ตามแผนทั้งหมด
 *   %Delay  = max(0, %Plan − %Result)
 *   variance = %Result − %Plan   (บวก = เร็วกว่าแผน · ลบ = ต่ำกว่าแผน)
 *
 * ⚠️ ราคาที่ต้องจ่ายของการนับแบบผ่อน: ถ้าคนทำงานนอกช่วงแผนล้วน ๆ %Result จะสวยทั้งที่ไม่ได้ทำ
 * ตามแผนเลย — กันด้วยธง `needsReview` ข้อ (ข) ที่จับ Actual นอกแผนโดยเฉพาะ อย่าถอดออก
 *
 * ทุก % ปัดเป็นจำนวนเต็มก่อนนำไปเทียบกัน เพื่อให้ตัวเลขที่คนเห็นบนจอกับคำตัดสิน "ตามแผน/ต่ำกว่าแผน"
 * มาจากชุดเดียวกันเสมอ (ไม่ใช่เห็น 60 เท่ากันแต่ระบบบอกว่าช้าไป 0.4%)
 */

export type ProgressTone = "no-plan" | "not-started" | "behind" | "on-track" | "ahead";

export type ActivityInput = {
  id: number;
  name: string;
  startDate: string | null;
  targetDate: string | null;
  /** ช่องสัปดาห์ที่บันทึกผลจริงไว้ (จาก BudgetProjectWeek.slot) */
  actualSlots: number[];
  /** กิจกรรมที่ต้องทำก่อน — ใช้แค่ "เตือน" ใน projectProgress() ห้ามใช้ขยับวันอัตโนมัติ */
  dependsOnActivityId?: number | null;
};

export type ActivityProgress = {
  id: number;
  name: string;
  planSlots: number[];
  actualSlots: number[];
  plannedCount: number;
  actualCount: number;
  /** สัปดาห์ตามแผนที่ทำแล้วจริง (ตัดที่นอกแผนออก) — ใช้ตัดสินว่า "เสร็จครบตามแผน" ไหม */
  onPlanDoneCount: number;
  /** ผลจริงที่ระบายไว้นอกช่วงแผน */
  offPlanCount: number;
  plannedElapsedCount: number;
  /** สัปดาห์ตามแผนที่ผ่านมาแล้วแต่ยังไม่ได้ทำ */
  missedCount: number;
  resultPct: number;
  planPct: number;
  delayPct: number;
  variancePct: number;
  tone: ProgressTone;
  complete: boolean;
  needsReview: boolean;
  reviewReason: string | null;
  bar: { pct: number; overflowPct: number };
  overflowBefore: boolean;
  overflowAfter: boolean;
};

export type ProjectProgress = {
  /** true = โครงการนี้ยังไม่มีกิจกรรม จึงตกกลับไปใช้ progress ที่กรอกมือแบบเดิม */
  usesManual: boolean;
  activities: ActivityProgress[];
  activitiesTotal: number;
  activitiesDone: number;
  needsReviewCount: number;
  plannedCount: number;
  actualCount: number;
  plannedElapsedCount: number;
  missedCount: number;
  resultPct: number;
  planPct: number;
  delayPct: number;
  variancePct: number;
  tone: ProgressTone;
  bar: { pct: number; overflowPct: number };
};

export type PortfolioProgress = {
  projectCount: number;
  /** เฉลี่ยแบบไม่ถ่วงน้ำหนัก — โครงการเล็กกับใหญ่มีน้ำหนักเท่ากัน (ใช้ที่หน้ารายการโครงการ) */
  avgResultPct: number;
  avgPlanPct: number;
  /** ถ่วงน้ำหนักด้วยจำนวนสัปดาห์ — สะท้อนปริมาณงานจริง (ใช้ที่หน้า Gantt รวม) */
  weightedResultPct: number;
  weightedPlanPct: number;
  totalPlanned: number;
  totalActual: number;
  totalPlannedElapsed: number;
  needsReviewCount: number;
  /** variance/tone ของคู่ "เฉลี่ย" — ต้องใช้คู่กับ avgResultPct/avgPlanPct เท่านั้น */
  variancePct: number;
  tone: ProgressTone;
  /** variance/tone ของคู่ "ถ่วงน้ำหนัก" — ต้องใช้คู่กับ weightedResultPct/weightedPlanPct เท่านั้น */
  weightedVariancePct: number;
  weightedTone: ProgressTone;
};

function pct(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

function toneOf(plannedCount: number, plannedElapsedCount: number, actualCount: number, variancePct: number): ProgressTone {
  if (plannedCount === 0) return "no-plan";
  if (plannedElapsedCount === 0 && actualCount === 0) return "not-started";
  if (variancePct < 0) return "behind";
  if (variancePct > 0) return "ahead";
  return "on-track";
}

export function activityProgress(input: ActivityInput, yearCe: number, now: Date): ActivityProgress {
  const range = planSlots(input.startDate, input.targetDate, yearCe);
  const cutoff = elapsedThroughSlot(now, yearCe);

  const planned = range.slots;
  const plannedSet = new Set(planned);
  // ผลจริงซ้ำช่องเดิมไม่ควรมี (DB มี unique [activityId, slot]) แต่กันไว้ไม่ให้นับซ้ำถ้าข้อมูลเพี้ยน
  const actual = [...new Set(input.actualSlots)].sort((a, b) => a - b);

  const plannedCount = planned.length;
  const actualCount = actual.length;
  const onPlanDoneCount = actual.filter((s) => plannedSet.has(s)).length;
  const offPlanCount = actualCount - onPlanDoneCount;
  const plannedElapsed = planned.filter((s) => s <= cutoff);
  const plannedElapsedCount = plannedElapsed.length;
  const actualSet = new Set(actual);
  const missedCount = plannedElapsed.filter((s) => !actualSet.has(s)).length;

  const resultPct = pct(actualCount, plannedCount);
  const planPct = pct(plannedElapsedCount, plannedCount);
  const variancePct = resultPct - planPct;

  const reasons: string[] = [];
  if (plannedElapsedCount > 0 && actualCount === 0) reasons.push("เลยช่วงที่วางแผนไว้แล้วแต่ยังไม่บันทึกผลจริง");
  if (offPlanCount > 0) reasons.push(`มีผลจริง ${offPlanCount} สัปดาห์อยู่นอกช่วงที่วางแผนไว้`);

  return {
    id: input.id,
    name: input.name,
    planSlots: planned,
    actualSlots: actual,
    plannedCount,
    actualCount,
    onPlanDoneCount,
    offPlanCount,
    plannedElapsedCount,
    missedCount,
    resultPct,
    planPct,
    delayPct: Math.max(0, planPct - resultPct),
    variancePct,
    tone: toneOf(plannedCount, plannedElapsedCount, actualCount, variancePct),
    complete: plannedCount > 0 && onPlanDoneCount === plannedCount,
    needsReview: reasons.length > 0,
    reviewReason: reasons.length > 0 ? reasons.join(" · ") : null,
    bar: splitBar(actualCount, plannedCount),
    overflowBefore: range.overflowBefore,
    overflowAfter: range.overflowAfter,
  };
}

export function projectProgress(input: {
  startDate: string | null;
  endDate: string | null;
  manualProgress: number;
  activities: ActivityInput[];
  yearCe: number;
  now: Date;
}): ProjectProgress {
  const { startDate, endDate, manualProgress, activities, yearCe, now } = input;

  // ── ทางถอย: โครงการที่ยังไม่มีกิจกรรม ──
  // ข้อมูลเดิมทั้งหมดในระบบเป็นแบบนี้ (มีแต่ progress กรอกมือ) ต้องแสดงได้เหมือนเดิม ห้ามพัง
  // แต่ยังคำนวณ %Plan จากช่วงเวลาของตัวโครงการเองได้ จึงยังมีแผนกำกับให้เทียบเสมอ
  if (activities.length === 0) {
    const range = planSlots(startDate, endDate, yearCe);
    const cutoff = elapsedThroughSlot(now, yearCe);
    const plannedCount = range.slots.length;
    const plannedElapsedCount = range.slots.filter((s) => s <= cutoff).length;
    const resultPct = Math.max(0, Math.min(100, Math.round(manualProgress)));
    const planPct = pct(plannedElapsedCount, plannedCount);
    const variancePct = resultPct - planPct;
    // แปลง % ที่กรอกมือกลับเป็น "จำนวนสัปดาห์" เพื่อให้โครงการแบบนี้ร่วมถ่วงน้ำหนักกับโครงการที่มี
    // กิจกรรมจริงได้ในภาพรวม — คลาดจาก resultPct ได้ไม่เกินการปัดเศษหนึ่งสัปดาห์
    const pseudoActual = Math.round((plannedCount * resultPct) / 100);
    return {
      usesManual: true,
      activities: [],
      activitiesTotal: 0,
      activitiesDone: 0,
      needsReviewCount: 0,
      plannedCount,
      actualCount: pseudoActual,
      plannedElapsedCount,
      missedCount: Math.max(0, plannedElapsedCount - pseudoActual),
      resultPct,
      planPct,
      delayPct: Math.max(0, planPct - resultPct),
      variancePct,
      tone: toneOf(plannedCount, plannedElapsedCount, pseudoActual, variancePct),
      bar: splitBar(pseudoActual, plannedCount),
    };
  }

  const rawRows = activities.map((a) => activityProgress(a, yearCe, now));
  // เตือน (ไม่บล็อก/ไม่ขยับวันใดๆ) กิจกรรมที่เริ่มทำจริงแล้ว ทั้งที่กิจกรรมที่ต้องทำก่อนยังไม่เสร็จ —
  // ต้องทำที่ระดับนี้ (ไม่ใช่ใน activityProgress) เพราะต้องมองเห็นกิจกรรมพี่น้องทั้งหมดในโครงการ
  const byId = new Map(rawRows.map((r) => [r.id, r]));
  const nameById = new Map(activities.map((a) => [a.id, a.name]));
  const rows = activities.map((a, i) => {
    const r = rawRows[i];
    const dep = a.dependsOnActivityId != null ? byId.get(a.dependsOnActivityId) : null;
    if (!dep || dep.complete || r.actualCount === 0) return r;
    const reason = `เริ่มทำก่อนกิจกรรม "${nameById.get(a.dependsOnActivityId!) ?? "?"}" ที่ต้องทำก่อนจะเสร็จ`;
    return {
      ...r,
      needsReview: true,
      reviewReason: r.reviewReason ? `${r.reviewReason} · ${reason}` : reason,
    };
  });
  const plannedCount = rows.reduce((s, r) => s + r.plannedCount, 0);
  const actualCount = rows.reduce((s, r) => s + r.actualCount, 0);
  const plannedElapsedCount = rows.reduce((s, r) => s + r.plannedElapsedCount, 0);
  const missedCount = rows.reduce((s, r) => s + r.missedCount, 0);

  const resultPct = pct(actualCount, plannedCount);
  const planPct = pct(plannedElapsedCount, plannedCount);
  const variancePct = resultPct - planPct;

  return {
    usesManual: false,
    activities: rows,
    activitiesTotal: rows.length,
    activitiesDone: rows.filter((r) => r.complete).length,
    needsReviewCount: rows.filter((r) => r.needsReview).length,
    plannedCount,
    actualCount,
    plannedElapsedCount,
    missedCount,
    resultPct,
    planPct,
    delayPct: Math.max(0, planPct - resultPct),
    variancePct,
    tone: toneOf(plannedCount, plannedElapsedCount, actualCount, variancePct),
    bar: splitBar(actualCount, plannedCount),
  };
}

export function portfolioProgress(projects: ProjectProgress[]): PortfolioProgress {
  const projectCount = projects.length;
  const totalPlanned = projects.reduce((s, p) => s + p.plannedCount, 0);
  const totalActual = projects.reduce((s, p) => s + p.actualCount, 0);
  const totalPlannedElapsed = projects.reduce((s, p) => s + p.plannedElapsedCount, 0);

  const avgResultPct = projectCount ? Math.round(projects.reduce((s, p) => s + p.resultPct, 0) / projectCount) : 0;
  const avgPlanPct = projectCount ? Math.round(projects.reduce((s, p) => s + p.planPct, 0) / projectCount) : 0;
  const weightedResultPct = pct(totalActual, totalPlanned);
  const weightedPlanPct = pct(totalPlannedElapsed, totalPlanned);
  // ⚠️ ต้องแยกสองชุด — เดิมคืน variance จากคู่ "เฉลี่ย" ชุดเดียว แล้วหน้า Gantt เอาไปแปะข้าง
  // weightedResultPct ทำให้ผู้ใช้เห็น "43%" คู่กับคำว่า "ต่ำกว่าแผน 33%" ที่คำนวณจากเลขคนละชุด
  const variancePct = avgResultPct - avgPlanPct;
  const weightedVariancePct = weightedResultPct - weightedPlanPct;

  return {
    projectCount,
    avgResultPct,
    avgPlanPct,
    weightedResultPct,
    weightedPlanPct,
    totalPlanned,
    totalActual,
    totalPlannedElapsed,
    needsReviewCount: projects.reduce((s, p) => s + p.needsReviewCount, 0),
    variancePct,
    tone: toneOf(totalPlanned, totalPlannedElapsed, totalActual, variancePct),
    weightedVariancePct,
    weightedTone: toneOf(totalPlanned, totalPlannedElapsed, totalActual, weightedVariancePct),
  };
}

/**
 * ช่วงเวลา (แผน/ผลจริง) สำหรับวาดแท่งไทม์ไลน์ระดับ "ทั้งโครงการ" (รวมทุกกิจกรรมเข้าด้วยกัน)
 *
 * ใช้ร่วมกันทั้งฝั่งจอ (ProjectsGanttClient — แถวโครงการหลักก่อนกาง/ยุบกิจกรรมย่อย) และฝั่ง PDF
 * (buildBudgetProjectPortfolioSpec) เพื่อให้แท่งบนจอกับแท่งใน PDF มาจากสูตรเดียวกันเป๊ะ ไม่ใช่คำนวณ
 * ซ้ำคนละที่แล้วเสี่ยงหลุด sync กัน (wayfinder ticket #43)
 */
export function projectTimelineRuns(input: {
  startDate: string; endDate: string; progress: ProjectProgress; yearCe: number;
}): { planRuns: WeekRun[]; actualRuns: WeekRun[] } {
  const { startDate, endDate, progress, yearCe } = input;
  // โครงการที่ยังไม่มีกิจกรรม (usesManual) ไม่มี union ของกิจกรรมให้รวม — ใช้ช่วงเวลาของตัวโครงการเอง
  // เป็นแผน และไม่มีผลจริงให้วาด (progress กรอกมือ ไม่ใช่สัปดาห์ที่ติ๊กจริง)
  if (progress.usesManual) {
    return { planRuns: groupRuns(planSlots(startDate, endDate, yearCe).slots), actualRuns: [] };
  }
  const planUnion = [...new Set(progress.activities.flatMap((a) => a.planSlots))].sort((x, y) => x - y);
  const actualUnion = [...new Set(progress.activities.flatMap((a) => a.actualSlots))].sort((x, y) => x - y);
  return { planRuns: groupRuns(planUnion), actualRuns: groupRuns(actualUnion) };
}

/**
 * ความคืบหน้าสะสมรายเดือน สำหรับกราฟ Trend — คืน 12 จุดเสมอ (ม.ค.–ธ.ค.)
 *
 * ทั้งสองเส้นหารด้วย "สัปดาห์ตามแผนทั้งหมด" ตัวเดียวกัน เพื่อให้อ่านเทียบกันได้ตรง ๆ ว่าถึงสิ้นเดือนนั้น
 * ควรได้เท่าไหร่ (planPct) กับทำได้จริงเท่าไหร่ (actualPct) — actualPct เกิน 100 ได้ตามกติกาแบบผ่อน
 *
 * ⚠️ ไม่ตัดที่ "วันนี้" โดยตั้งใจ: เส้นแผนต้องวิ่งจนจบปีให้เห็นเป้าหมายข้างหน้า ส่วนเส้นผลจริงจะแบนราบเอง
 * หลังเดือนปัจจุบันเพราะยังไม่มีใครกรอกช่องอนาคต (ถ้าตัดทิ้งจะเหลือกราฟครึ่งใบและดูเหมือนข้อมูลหาย)
 */
export function monthlyTrend(activities: ActivityInput[], yearCe: number): { planPct: number; actualPct: number }[] {
  const planned: number[] = [];
  const actual: number[] = [];
  for (const a of activities) {
    planned.push(...planSlots(a.startDate, a.targetDate, yearCe).slots);
    actual.push(...new Set(a.actualSlots));
  }
  const total = planned.length;
  return Array.from({ length: 12 }, (_, m) => {
    const cutoff = m * 4 + 3; // ช่องสุดท้ายของเดือนนั้น (W4)
    return {
      planPct: pct(planned.filter((s) => s <= cutoff).length, total),
      actualPct: pct(actual.filter((s) => s <= cutoff).length, total),
    };
  });
}

/** ข้อความสั้น ๆ เทียบกับแผน — ใช้ต่อท้าย % ทุกที่ที่แสดงความคืบหน้า (ทุกตัวเลขต้องมีแผนกำกับ) */
export function varianceLabel(tone: ProgressTone, variancePct: number): string {
  switch (tone) {
    case "no-plan": return "ยังไม่ได้วางแผน";
    case "not-started": return "ยังไม่เริ่ม";
    case "behind": return `ต่ำกว่าแผน ${Math.abs(variancePct)}%`;
    case "ahead": return `เร็วกว่าแผน ${variancePct}%`;
    case "on-track": return "ตามแผน";
  }
}
