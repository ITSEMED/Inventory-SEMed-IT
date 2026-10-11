import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  budgetLine, buildTodo, estimatedRuns, monthIndexForYear, niceScale, shortBaht, usageBar,
  type BudgetDashboardData, type DashProject,
} from "./dashboard-view.pure";

const money = (n: number) => `฿${n.toLocaleString("en-US")}`;
const zeros = () => new Array<number>(12).fill(0);

function project(over: Partial<DashProject>): DashProject {
  return {
    id: 1, name: "ทำ AD", budget: 500000, spent: 0, status: "in_progress", resultPct: 63, planPct: 75, tone: "behind",
    label: "ต่ำกว่าแผน 12%", usesManual: false, activitiesTotal: 4, activitiesDone: 2, openIssues: 0,
    planRuns: [], actualRuns: [], ...over,
  };
}

function data(over: Partial<BudgetDashboardData>): BudgetDashboardData {
  const plan = zeros(); plan[0] = 500000;
  const paid = zeros(); paid[6] = 105000;
  return {
    year: 2569, planStatus: "approved", nowMonth: 9, nowSlot: 38,
    planByMonth: plan, committedByMonth: zeros(), paidByMonth: paid,
    categories: [{ id: 1, name: "Hardware", plan: 500000, committed: 0, paid: 105000 }],
    projects: [], pendingChangeRequests: 0, portfolio: { avgResultPct: 0, avgPlanPct: 0, variancePct: 0 }, ...over,
  };
}

describe("monthIndexForYear", () => {
  it("ปีปัจจุบันคืนเดือนของวันนี้ ปีก่อนคืน 11 ปีหน้าคืน -1", () => {
    assert.equal(monthIndexForYear(2569, "2026-10-11"), 9);
    assert.equal(monthIndexForYear(2568, "2026-10-11"), 11);
    assert.equal(monthIndexForYear(2570, "2026-10-11"), -1);
  });
});

describe("usageBar", () => {
  it("ยังไม่เกินงบ: ท่อนจ่ายจริงและจองรวมกันไม่เกิน 100", () => {
    const b = usageBar(1000, 200, 300);
    assert.deepEqual([b.paidW, b.holdW, b.overW], [30, 20, 0]);
  });
  it("เกินงบ: สเกลขยายตามยอดใช้ และส่วนเกินเป็นท่อนแยก", () => {
    const b = usageBar(1000, 500, 1000);
    assert.equal(b.scale, 1500);
    assert.equal(Math.round(b.paidW + b.holdW + b.overW), 100);
    assert.equal(Math.round(b.overW), 33);
  });
  it("ไม่มีงบและไม่มีรายจ่าย ไม่หารด้วยศูนย์", () => {
    assert.deepEqual(usageBar(0, 0, 0), { paidW: 0, holdW: 0, overW: 0, scale: 1 });
  });
});

describe("budgetLine", () => {
  it("ข้อมูลจริงปี 2569: คงเหลือ 395,000 ใช้ 21% ขีดแผนอยู่ปลายเส้น", () => {
    const l = budgetLine(data({}));
    assert.equal(l.remaining, 395000);
    assert.equal(l.usedPct, 21);
    assert.equal(l.planToDate, 500000);
    assert.equal(l.markPct, 100);
    assert.equal(l.tone, "ok");
  });
  it("ปีที่ยังไม่ถึง ไม่มีขีดแผนถึงเดือนนี้", () => {
    const l = budgetLine(data({ nowMonth: -1 }));
    assert.equal(l.markPct, null);
    assert.equal(l.planToDate, 0);
  });
  it("ใช้เกินงบ = low และ over เป็นยอดที่เกิน", () => {
    const paid = zeros(); paid[2] = 620000;
    const l = budgetLine(data({ paidByMonth: paid }));
    assert.equal(l.tone, "low");
    assert.equal(l.over, 120000);
  });
});

describe("buildTodo", () => {
  it("ทุกอย่างปกติ = ไม่มีรายการ", () => {
    assert.deepEqual(buildTodo(data({}), money), []);
  });
  it("เรียง เกินงบ → แผนยังไม่อนุมัติ → คำขอแก้ไข → ช้ากว่าแผน → ปัญหายังไม่ปิด", () => {
    const items = buildTodo(data({
      planStatus: "reviewing", pendingChangeRequests: 2,
      categories: [{ id: 7, name: "Software", plan: 100, committed: 0, paid: 150 }],
      projects: [project({ id: 3, openIssues: 1 })],
    }), money);
    assert.deepEqual(items.map((i) => i.key), ["over-7", "plan", "cr", "behind-3", "issue-3"]);
    assert.equal(items[0].tone, "crit");
    assert.equal(items[3].href, "/budget/projects/3");
  });
  it("ปีที่ยังไม่มีแผนงบ บอกว่ายังไม่มีแผน", () => {
    const items = buildTodo(data({ planStatus: null }), money);
    assert.equal(items[0].tag, "ยังไม่มีแผน");
  });
  it("โครงการสถานะล่าช้าที่ไม่มีปัญหาเปิดอยู่ ถูกทักว่ายังไม่มีมาตรการแก้", () => {
    const [it0] = buildTodo(data({ projects: [project({ status: "delayed" })] }), money);
    assert.equal(it0.tag, "ล่าช้า ยังไม่มีมาตรการแก้");
  });
  it("หมวดที่ไม่ได้ตั้งงบแต่มีรายจ่าย ไม่นับว่าเกินงบ (ไม่มีเพดานให้เทียบ)", () => {
    const items = buildTodo(data({ categories: [{ id: 2, name: "ค่าเช่า", plan: 0, committed: 0, paid: 900 }] }), money);
    assert.deepEqual(items, []);
  });
});

describe("niceScale / shortBaht", () => {
  it("ปลายบนของแกนไม่ต่ำกว่าค่าสูงสุดและเป็นเลขกลม", () => {
    assert.deepEqual(niceScale(500000), { step: 200000, top: 800000 });
    assert.deepEqual(niceScale(0), { step: 1, top: 4 });
    for (const v of [1, 99, 1234, 4_200_000]) assert.ok(niceScale(v).top >= v);
  });
  it("ย่อจำนวนเงินบนแกน", () => {
    assert.equal(shortBaht(1_500_000), "1.5ล้าน");
    assert.equal(shortBaht(2_000_000), "2ล้าน");
    assert.equal(shortBaht(105000), "105K");
    assert.equal(shortBaht(0), "0");
  });
});

describe("estimatedRuns", () => {
  it("ตัดแถบแผนตาม % ที่กรอกมือ ข้ามช่วงได้", () => {
    const plan = [{ start: 0, end: 3 }, { start: 8, end: 11 }];
    assert.deepEqual(estimatedRuns(plan, 50), [{ start: 0, end: 3 }]);
    assert.deepEqual(estimatedRuns(plan, 75), [{ start: 0, end: 3 }, { start: 8, end: 9 }]);
    assert.deepEqual(estimatedRuns(plan, 0), []);
  });
});
