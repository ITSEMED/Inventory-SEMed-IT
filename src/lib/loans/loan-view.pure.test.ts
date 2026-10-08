import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, boardBar, boardDays, countLoans, dayDiff, deviceState, elapsedPct, loanDays, loanGroup,
  matchesLoanFilter, shortDate, shortRange, sortQueue, BOARD_DAYS, type LoanSpan,
} from "./loan-view.pure";

const TODAY = "2026-10-08";
/** เทียบเฉพาะ key ที่ระบุ */
const part = (actual: unknown, expected: Record<string, unknown>) => {
  for (const k of Object.keys(expected)) assert.deepEqual((actual as Record<string, unknown> | null | undefined)?.[k], expected[k]);
};
const span = (status: LoanSpan["status"], start: string, end: string, id = 1) => ({ id, status, start, end });

describe("วันที่", () => {
  it("นับวันข้ามเดือนและปี", () => {
    assert.equal(dayDiff("2026-10-08", "2026-10-05"), 3);
    assert.equal(dayDiff("2027-01-01", "2026-12-31"), 1);
    assert.equal(addDays("2026-10-31", 1), "2026-11-01");
    assert.equal(addDays(TODAY, -8), "2026-09-30");
  });
  it("จัดรูปวันแบบสั้น", () => {
    assert.equal(shortDate("2026-10-09"), "9 ต.ค.");
    assert.equal(shortRange("2026-09-30", "2026-10-02"), "30 ก.ย. – 2 ต.ค.");
    assert.equal(shortRange(TODAY, TODAY), "8 ต.ค.");
  });
  it("จำนวนวันที่ยืมนับทั้งสองปลาย", () => {
    assert.equal(loanDays({ start: TODAY, end: TODAY }), 1);
    assert.equal(loanDays({ start: "2026-10-06", end: TODAY }), 3);
  });
});

describe("กลุ่มของคิว", () => {
  it("เครื่องที่ออกไปแล้ว: เลยกำหนด = เกินกำหนดคืน · ครบกำหนดวันนี้ยังไม่เกิน", () => {
    assert.equal(loanGroup(span("picked_up", "2026-10-01", "2026-10-07"), TODAY), "overdue");
    assert.equal(loanGroup(span("picked_up", "2026-10-01", TODAY), TODAY), "out");
  });
  it("ใบที่ยังไม่รับเครื่องไม่นับว่าเกินกำหนด แม้เลยวันคืนแล้ว", () => {
    assert.equal(loanGroup(span("approved", "2026-10-01", "2026-10-02"), TODAY), "approved");
    assert.equal(loanGroup(span("requested", "2026-10-01", "2026-10-02"), TODAY), "requested");
  });
  it("ตัวกรอง 'กำลังยืม' รวมใบที่เกินกำหนด", () => {
    const late = span("picked_up", "2026-10-01", "2026-10-05");
    assert.equal(matchesLoanFilter(late, "picked", TODAY), true);
    assert.equal(matchesLoanFilter(late, "overdue", TODAY), true);
    assert.equal(matchesLoanFilter(span("picked_up", "2026-10-01", "2026-10-09"), "overdue", TODAY), false);
  });
  it("นับจำนวนตามกลุ่ม ครบกำหนดวันนี้ และถึงวันนัดรับ", () => {
    const c = countLoans([
      span("picked_up", "2026-10-01", "2026-10-05"),
      span("picked_up", "2026-10-06", TODAY),
      span("picked_up", "2026-10-06", "2026-10-10"),
      span("approved", "2026-10-07", "2026-10-09"),
      span("approved", "2026-10-12", "2026-10-14"),
      span("requested", "2026-10-09", "2026-10-09"),
    ], TODAY);
    assert.deepEqual(c, { overdue: 1, out: 2, approved: 2, requested: 1, dueToday: 1, pickupDue: 1 });
  });
  it("เรียงคิว: เกินกำหนด → รออนุมัติ → รอมารับ → กำลังยืม", () => {
    const sorted = sortQueue([
      span("picked_up", "2026-10-06", "2026-10-10", 1),
      span("approved", "2026-10-12", "2026-10-14", 2),
      span("requested", "2026-10-09", "2026-10-09", 3),
      span("picked_up", "2026-10-01", "2026-10-05", 4),
      span("approved", "2026-10-07", "2026-10-09", 5),
    ], TODAY);
    assert.deepEqual(sorted.map((l) => l.id), [4, 3, 5, 2, 1]);
  });
});

describe("สถานะของเครื่อง", () => {
  it("ไม่มีใบเปิด = ว่าง ไม่มีกำหนด", () => {
    assert.deepEqual(deviceState([], TODAY), { kind: "free", next: null, until: null });
  });
  it("มีคนถือเครื่อง: เลยกำหนดเป็น late", () => {
    assert.equal(deviceState([span("picked_up", "2026-10-01", "2026-10-05")], TODAY).kind, "late");
    assert.equal(deviceState([span("picked_up", "2026-10-06", TODAY)], TODAY).kind, "out");
  });
  it("ใบอนุมัติแล้วที่ถึงวันนัดรับ = รอผู้ยืมมารับ ไม่ใช่ว่าง", () => {
    assert.equal(deviceState([span("approved", "2026-10-07", "2026-10-09")], TODAY).kind, "waiting");
    assert.equal(deviceState([span("approved", TODAY, "2026-10-09")], TODAY).kind, "waiting");
  });
  it("มีจองในอนาคต = ว่างถึงวันก่อนวันเริ่ม", () => {
    part(deviceState([span("approved", "2026-10-12", "2026-10-14")], TODAY), { kind: "free", until: "2026-10-11" });
    part(deviceState([span("requested", "2026-10-10", "2026-10-11")], TODAY), { kind: "free", until: "2026-10-09" });
  });
  it("คำขอที่ยังไม่อนุมัติและถึงวันแล้ว ไม่กันเครื่อง และไม่บอกวันว่างย้อนหลัง", () => {
    part(deviceState([span("requested", "2026-10-07", "2026-10-09")], TODAY), { kind: "free", until: null });
  });
});

describe("ตารางจอง", () => {
  it("ช่วงที่แสดงเริ่มก่อนวันนี้ 2 วัน รวม 14 วัน", () => {
    const days = boardDays(TODAY);
    assert.equal(days.length, BOARD_DAYS);
    assert.equal(days[0].iso, "2026-10-06");
    part(days[2], { iso: TODAY, isToday: true, dow: "พฤ", day: 8 });
    assert.equal(days.find((d) => d.iso === "2026-10-11")?.isSunday, true);
  });
  it("แท่งถูกตัดให้อยู่ในช่วงที่แสดง", () => {
    const bar = boardBar(span("picked_up", "2026-10-01", "2026-10-09"), TODAY);
    part(bar, { kind: "out", leftPct: 0 });
    assert.ok(Math.abs((bar!.widthPct) - ((4 / 14) * 100)) < 1e-9);
  });
  it("ใบที่เกินกำหนดลากถึงวันนี้", () => {
    const bar = boardBar(span("picked_up", "2026-10-02", "2026-10-05"), TODAY);
    assert.equal(bar?.kind, "late");
    assert.ok(Math.abs((bar!.widthPct) - ((3 / 14) * 100)) < 1e-9);
  });
  it("ใบที่อยู่นอกช่วงทั้งแท่งไม่ถูกวาด", () => {
    assert.equal(boardBar(span("approved", "2026-11-01", "2026-11-03"), TODAY), null);
    assert.equal(boardBar(span("requested", "2026-09-01", "2026-09-03"), TODAY), null);
  });
  it("ชนิดของแท่งตามสถานะ", () => {
    assert.equal(boardBar(span("approved", "2026-10-12", "2026-10-14"), TODAY)?.kind, "ok");
    part(boardBar(span("requested", "2026-10-09", "2026-10-09"), TODAY), { kind: "req", leftPct: (3 / 14) * 100 });
  });
});

describe("แถบช่วงยืม", () => {
  it("ร้อยละที่ผ่านไปนับวันนี้ด้วย และไม่เกิน 100", () => {
    assert.equal(elapsedPct({ start: "2026-10-05", end: "2026-10-09" }, TODAY), 80);
    assert.equal(elapsedPct({ start: "2026-10-01", end: "2026-10-05" }, TODAY), 100);
    assert.equal(elapsedPct({ start: "2026-10-10", end: "2026-10-12" }, TODAY), 0);
  });
});
