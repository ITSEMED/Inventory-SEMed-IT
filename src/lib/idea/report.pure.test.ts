import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildIdeaReport, canShow, cumulative, deptButterfly, drillRows, featuredIdeas, fiscalYearOf, fiscalYearRange, monthsStarted, presentStatus, rankTop,
  type IdeaReportRow,
} from "./report.pure";

function row(p: Partial<IdeaReportRow> & { id: number }, sup: (string | null)[] = []): IdeaReportRow {
  return {
    ideaNo: `II-${p.id}`, title: `ไอเดีย ${p.id}`, systemTag: "his", department: "แพทย์", status: "new", published: false,
    description: "", frequency: null, workaround: null, createdDate: "2025-10-05", decidedDate: null, project: null,
    supporters: sup.map((d, k) => ({ employeeId: p.id * 100 + k, department: d })),
    ...p,
  };
}

describe("ปีงบของไอเดีย (Idea fiscal year)", () => {
  it("ปีงบเริ่ม 1 ต.ค. — 30 ก.ย. ยังเป็นปีงบเก่า", () => {
    assert.equal(fiscalYearOf("2025-10-01"), 2569);
    assert.equal(fiscalYearOf("2026-09-30"), 2569);
    assert.equal(fiscalYearOf("2026-10-01"), 2570);
  });
  it("ช่วงวันของปีงบ", () => assert.deepEqual(fiscalYearRange(2570), { from: "2026-10-01", to: "2027-10-01" }));
  it("เดือนที่เริ่มแล้ว: ปีงบปัจจุบัน/ที่ผ่านมา/อนาคต", () => {
    assert.equal(monthsStarted(2570, "2026-11-04"), 2);
    assert.equal(monthsStarted(2569, "2026-11-04"), 12);
    assert.equal(monthsStarted(2571, "2026-11-04"), 0);
  });
});

describe("buildIdeaReport", () => {
  const rows = [
    row({ id: 1, status: "promoted", createdDate: "2025-10-02" }, ["แพทย์", "พยาบาล"]),
    row({ id: 2, status: "rejected", createdDate: "2025-11-02", department: null }),
    row({ id: 3, status: "rejected", createdDate: "2026-09-29", systemTag: "crm" }, ["พยาบาล"]),
    row({ id: 4, status: "reviewing", createdDate: "2026-01-15", systemTag: "other" }, ["แพทย์", "แพทย์", null]),
  ];
  const r = buildIdeaReport(rows);
  it("นับรวม สถานะ และอัตรายกเป็นโครงการ = promoted ÷ (promoted + rejected)", () => {
    assert.equal(r.total, 4); assert.equal(r.decided, 3); assert.equal(r.open, 1);
    assert.equal(r.promotionRate, 33);
  });
  it("ไม่มีใบที่ตัดสิน → อัตราเป็น null ไม่ใช่ 0", () => assert.equal(buildIdeaReport([row({ id: 9 })]).promotionRate, null));
  it("รายเดือนเรียง ต.ค.→ก.ย.", () => {
    assert.equal(r.byMonth[0], 1); assert.equal(r.byMonth[1], 1); assert.equal(r.byMonth[3], 1); assert.equal(r.byMonth[11], 1);
  });
  it("แผนกที่เจอเหมือนกันนับคนไม่ซ้ำ และนับใบ · แผนกว่าง = ไม่ระบุแผนก", () => {
    const doc = r.affected.find((a) => a.name === "แพทย์")!;
    assert.equal(doc.people, 3); assert.equal(doc.ideas, 2);
    assert.ok(r.proposers.some((p) => p.name === "ไม่ระบุแผนก"));
    assert.equal(r.supportTotal, 6);
  });
  it("10 อันดับเฉพาะใบที่ยังเปิดและมีคนกด", () => assert.deepEqual(rankTop(rows).map((x) => x.id), [4]));
});

describe("โหมดนำเสนอ — ผู้ชม", () => {
  const rows = [
    row({ id: 1, status: "reviewing", published: false }, ["ก", "ข", "ค"]),
    row({ id: 2, status: "parked", published: true }, ["ก"]),
    row({ id: 3, status: "promoted", published: false }),
    row({ id: 4, status: "rejected" }),
  ];
  const rep = buildIdeaReport(rows);
  it("พนักงานเห็น \"ไม่ผ่าน\" เป็น \"ปิดเรื่อง\"", () => {
    assert.equal(presentStatus("rejected", "staff"), "closed");
    assert.equal(presentStatus("rejected", "exec"), "rejected");
  });
  it("พนักงานเห็นชื่อเฉพาะใบที่เผยแพร่", () => {
    assert.equal(canShow(rows[0], "staff"), false); assert.equal(canShow(rows[0], "exec"), true);
  });
  it("ไอเดียเด่น: 5 อันดับแรก + ใบที่ยกเป็นโครงการ · พนักงานข้ามใบที่ไม่เผยแพร่", () => {
    assert.deepEqual(featuredIdeas(rep, rows, "exec").map((f) => f.row.id), [1, 2, 3]);
    assert.deepEqual(featuredIdeas(rep, rows, "staff").map((f) => f.row.id), [2]);
  });
  it("เจาะดูตามสถานะใช้ป้ายของผู้ชม", () => {
    assert.deepEqual(drillRows(rows, { k: "status", s: "closed" }, "staff").map((x) => x.id), [4]);
    assert.deepEqual(drillRows(rows, { k: "dept", d: "ก" }, "exec").map((x) => x.id), [1, 2]);
  });
  it("กราฟผีเสื้อและยอดสะสม", () => {
    assert.equal(deptButterfly(rows).find((d) => d.name === "ก")!.supports, 2);
    assert.deepEqual(cumulative([1, 0, 2]), [1, 1, 3]);
  });
});
