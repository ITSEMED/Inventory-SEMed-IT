import { test } from "node:test";
import assert from "node:assert/strict";
import { LIST_TABS, matchTab, tabCounts, listSort, fmtRelDue, initials, avatarTone, paginate } from "./list-logic";
import type { Row } from "./shared";

/** สร้าง Row ปลอมสำหรับเทสต์ — ระบุเฉพาะฟิลด์ที่ตรรกะใช้ ที่เหลือใส่ค่าว่าง */
function row(p: Partial<Row> & { id: number }): Row {
  return {
    id: p.id, requestNo: p.requestNo ?? `RQ-${p.id}`, trackToken: null,
    reporterName: "ก", reporterPhone: null, departmentId: null, departmentName: null, location: "",
    problemTypes: [], description: "", priority: p.priority ?? "medium",
    impact: p.impact ?? p.priority ?? "medium", urgency: p.urgency ?? null,
    urgencyAssessedAt: null, urgencyAssessedByEmail: null,
    status: p.status ?? "new", incidentDate: null,
    createdAt: p.createdAt ?? "2026-07-01T00:00:00.000Z",
    dueDate: p.dueDate ?? "2026-07-02T00:00:00.000Z",
    overdue: p.overdue ?? false,
    responseDueDate: p.responseDueDate ?? "2026-07-02T00:00:00.000Z",
    respondedAt: p.respondedAt ?? null, responseOverdue: p.responseOverdue ?? false,
    assignedToEmail: p.assignedToEmail ?? null,
    resolutionNote: null, extraData: null, attachments: [],
    closedAt: p.closedAt ?? null,
    convertedTicketId: null, convertedTicket: p.convertedTicket ?? null,
    streamCode: p.streamCode ?? "it_support", streamName: p.streamName ?? "IT support", streamAccent: p.streamAccent ?? "sky",
    reporterConfirmedAt: p.reporterConfirmedAt ?? null, reporterRepliedAt: p.reporterRepliedAt ?? null,
    committedDueDate: p.committedDueDate ?? null,
  };
}

test("LIST_TABS มี 9 แท็บ เริ่มด้วย all/overdue/unassigned", () => {
  assert.equal(LIST_TABS.length, 9);
  assert.deepEqual(LIST_TABS.slice(0, 3).map((t) => t.key), ["all", "overdue", "unassigned"]);
});

test("matchTab: all รับทุกแถว", () => {
  assert.equal(matchTab(row({ id: 1, status: "closed" }), "all"), true);
});

test("matchTab: overdue/unassigned", () => {
  assert.equal(matchTab(row({ id: 1, overdue: true }), "overdue"), true);
  assert.equal(matchTab(row({ id: 2, overdue: false }), "overdue"), false);
  assert.equal(matchTab(row({ id: 3, assignedToEmail: null }), "unassigned"), true);
  assert.equal(matchTab(row({ id: 4, assignedToEmail: "a@b.c" }), "unassigned"), false);
});

test("matchTab: converted → คอลัมน์ ส่งซ่อมอยู่ ไม่ใช่ ปิดแล้ว", () => {
  const r = row({ id: 1, status: "converted", convertedTicket: { ticketNo: "RP-1", status: "in_progress" } });
  assert.equal(matchTab(r, "converted"), true);
  assert.equal(matchTab(r, "closed"), false);
});

test("matchTab: ใบซ่อมคืนแล้ว → คำร้องต้องถูกซิงก์เป็น closed แล้ว (ไม่ใช่หน้าที่ของ columnOf)", () => {
  const r = row({ id: 1, status: "closed", convertedTicket: { ticketNo: "RP-1", status: "returned" } });
  assert.equal(matchTab(r, "closed"), true);
  assert.equal(matchTab(r, "converted"), false);
});

test("matchTab: waiting_parts มีคอลัมน์ของตัวเอง", () => {
  assert.equal(matchTab(row({ id: 1, status: "waiting_parts" }), "waiting_parts"), true);
});

test("columnOf: on_hold ที่เลิกใช้แล้วตกไปกอง กำลังตรวจสอบ", () => {
  assert.equal(matchTab(row({ id: 1, status: "on_hold" }), "reviewing"), true);
});

test("tabCounts นับครบทุกแท็บ", () => {
  const rows = [
    row({ id: 1, status: "new", overdue: true }),
    row({ id: 2, status: "reviewing", assignedToEmail: "a@b.c" }),
    row({ id: 3, status: "converted", convertedTicket: { ticketNo: "RP-1", status: "open" } }),
  ];
  const c = tabCounts(rows);
  assert.equal(c.all, 3);
  assert.equal(c.overdue, 1);
  assert.equal(c.unassigned, 2);
  assert.equal(c.new, 1);
  assert.equal(c.converted, 1);
  assert.equal(c.closed, 0);
});

test("listSort prio: เกินกำหนดขึ้นก่อน", () => {
  const rows = [row({ id: 1 }), row({ id: 2, overdue: true })];
  assert.deepEqual(listSort(rows, "prio").map((r) => r.id), [2, 1]);
});

test("listSort recent: แจ้งใหม่สุดขึ้นก่อน", () => {
  const rows = [
    row({ id: 1, createdAt: "2026-07-01T00:00:00.000Z" }),
    row({ id: 2, createdAt: "2026-07-05T00:00:00.000Z" }),
  ];
  assert.deepEqual(listSort(rows, "recent").map((r) => r.id), [2, 1]);
});

test("listSort ไม่แก้ array เดิม", () => {
  const rows = [row({ id: 1 }), row({ id: 2, overdue: true })];
  listSort(rows, "prio");
  assert.deepEqual(rows.map((r) => r.id), [1, 2]);
});

test("fmtRelDue: ปิดงานแล้ว", () => {
  assert.deepEqual(fmtRelDue("2026-07-02T00:00:00.000Z", 0, true), { text: "ปิดแล้ว", overdue: false, outsideHours: false });
});

/**
 * fmtRelDue นับ "เวลาทำการ" ไม่ใช่นาฬิกา 24 ชม. (เปลี่ยนเมื่อ 2569-09-02)
 * เคสทดสอบจึงต้องตั้งเวลาให้อยู่ในเวลาทำการจริง — ค่าเริ่มต้นคือ จ.-ส. 08:00-17:00 (9 ชม./วัน)
 * 2 ก.ค. 2026 = วันพฤหัส · เขียนเป็นเวลาไทยเพื่อให้อ่านรู้เรื่องและไม่ผูกกับ TZ ของเครื่องที่รัน
 */
const thTime = (y: number, m: number, d: number, hh: number, mm = 0) =>
  new Date(Date.UTC(y, m - 1, d, hh, mm) - 7 * 60 * 60 * 1000).getTime();

test("fmtRelDue: หน่วยนาที / ชั่วโมง / วันทำการ", () => {
  const due = thTime(2026, 7, 2, 15, 0); // พฤหัส 15:00
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 7, 2, 14, 30), false), {
    text: "เหลือ 30 นาที",
    overdue: false,
    outsideHours: false,
  });
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 7, 2, 11, 0), false), {
    text: "เหลือ 4 ชม.",
    overdue: false,
    outsideHours: false,
  });
  // ย้อนไป 3 วันทำการ = จันทร์ 29 มิ.ย. 15:00 (อาทิตย์ไม่นับ)
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 6, 29, 15, 0), false), {
    text: "เหลือ 3 วันทำการ",
    overdue: false,
    outsideHours: false,
  });
});

test("fmtRelDue: ข้ามคืนไม่นับเวลานอกเวลาทำการ", () => {
  // เส้นตายพฤหัส 10:00 · ตอนนี้พุธ 16:00 → เหลือ 1 ชม.ของพุธ + 2 ชม.เช้าพฤหัส = 3 ชม.
  // (ถ้ายังนับ 24 ชม. จะได้ "เหลือ 18 ชม." ซึ่งทำให้คนวางแผนงานผิด)
  const due = thTime(2026, 7, 2, 10, 0);
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 7, 1, 16, 0), false), {
    text: "เหลือ 3 ชม.",
    overdue: false,
    outsideHours: false,
  });
});

test("fmtRelDue: เกินกำหนด", () => {
  const due = thTime(2026, 7, 2, 10, 0);
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 7, 2, 14, 0), false), {
    text: "เกิน 4 ชม.",
    overdue: true,
    outsideHours: false,
  });
});

test("fmtRelDue: วันอาทิตย์นาฬิกาไม่เดิน", () => {
  // เส้นตายเสาร์ 4 ก.ค. 16:00 · ตอนนี้อาทิตย์ 5 ก.ค. 12:00 → เกินแค่ 1 ชม. (ของเสาร์) ไม่ใช่ 20 ชม.
  const due = thTime(2026, 7, 4, 16, 0);
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), thTime(2026, 7, 5, 12, 0), false), {
    text: "เกิน 1 ชม.",
    overdue: true,
    outsideHours: true,
  });
});

test("initials: ตัวอักษรแรกของชื่อ / ไม่มีชื่อ = +", () => {
  assert.equal(initials("ปรเมศวร์ พันธ์เรืองฤทธิ์"), "ป");
  assert.equal(initials(null), "+");
});

test("avatarTone: คีย์เดิมได้สีเดิมเสมอ", () => {
  assert.equal(avatarTone("a@b.c"), avatarTone("a@b.c"));
  assert.equal(typeof avatarTone(null), "string");
});

import { WORKFLOW_STEPS, stepIndexOf } from "./shared";

test("stepIndexOf: maps each status to its stepper index in order", () => {
  assert.equal(stepIndexOf("new"), 0);
  assert.equal(stepIndexOf("reviewing"), 1);
  assert.equal(stepIndexOf("waiting_parts"), 2);
  assert.equal(stepIndexOf("converted"), 3);
  assert.equal(stepIndexOf("testing"), 4);
  assert.equal(stepIndexOf("closed"), 5);
});

test("stepIndexOf: converted (ส่งซ่อมอยู่) is NOT the last step — งานยังไม่จบ", () => {
  assert.ok(stepIndexOf("converted") < stepIndexOf("closed"));
});

test("stepIndexOf: on_hold ที่เลิกใช้แล้ว ตกไปขั้นคัดกรอง ไม่ใช่ขั้น 0", () => {
  assert.equal(stepIndexOf("on_hold"), 1);
});

test("stepIndexOf: unknown status falls back to first step", () => {
  assert.equal(stepIndexOf("bogus"), 0);
});

test("WORKFLOW_STEPS: 6 ขั้นเรียงตามเส้นทางจริง (รอทดสอบก่อนปิด — 2569-10-29)", () => {
  assert.deepEqual(
    WORKFLOW_STEPS.map((s) => s.key),
    ["new", "reviewing", "waiting_parts", "converted", "testing", "closed"]
  );
});

const paginateItems = Array.from({ length: 25 }, (_, i) => i + 1);

test("paginate: slices the requested page", () => {
  const p1 = paginate(paginateItems, 1, 12);
  assert.deepEqual(p1.items, paginateItems.slice(0, 12));
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.page, 1);

  const p3 = paginate(paginateItems, 3, 12);
  assert.deepEqual(p3.items, [25]);
});

test("paginate: clamps a page number beyond the last page down to the last page", () => {
  const p = paginate(paginateItems, 99, 12);
  assert.equal(p.page, 3);
  assert.deepEqual(p.items, [25]);
});

test("paginate: clamps page numbers below 1 up to 1", () => {
  const p = paginate(paginateItems, 0, 12);
  assert.equal(p.page, 1);
});

test("paginate: returns totalPages 1 (not 0) for an empty list", () => {
  const p = paginate([], 1, 12);
  assert.equal(p.totalPages, 1);
  assert.deepEqual(p.items, []);
});

// ---------- งานปิดแล้วแยกไปการ์ดท้ายหน้า (2569-09-23) ----------
import { splitClosed, recentClosed, buildListTabs } from "./list-logic";
import type { RequestWorkflow } from "./workflow";

test("splitClosed แยกแถวในคอลัมน์ที่หุบไว้ออกจากงานค้าง", () => {
  const rows = [{ id: 1, st: "new" }, { id: 2, st: "closed" }, { id: 3, st: "reviewing" }] as unknown as Row[];
  const colOf = (r: Row) => (r as unknown as { st: string }).st;
  const { open, closed } = splitClosed(rows, colOf, ["closed"]);
  assert.deepEqual(open.map((r) => r.id), [1, 3]);
  assert.deepEqual(closed.map((r) => r.id), [2]);
});

test("recentClosed เรียงเวลาปิดล่าสุดก่อน ตัดตาม limit และ null = เอาทั้งหมด", () => {
  const rows = [
    { id: 1, closedAt: "2026-09-01T00:00:00Z" },
    { id: 2, closedAt: null },
    { id: 3, closedAt: "2026-09-20T00:00:00Z" },
    { id: 4, closedAt: "2026-09-10T00:00:00Z" },
  ] as unknown as Row[];
  assert.deepEqual(recentClosed(rows, 2).map((r) => r.id), [3, 4]);
  assert.deepEqual(recentClosed(rows, null).map((r) => r.id), [3, 4, 1, 2]);
});

test("buildListTabs ตัดคอลัมน์ spotlight และคอลัมน์ที่หุบไว้ออก — แท็บ all = งานค้างทั้งหมด", () => {
  const wf = {
    columns: [{ key: "new", accent: "rose" }, { key: "reviewing", accent: "amber" }, { key: "closed", accent: "emerald" }],
    spotlightColumn: "new",
    collapseColumns: ["closed"],
  } as unknown as RequestWorkflow;
  const tabs = buildListTabs(wf);
  const keys = tabs.map((t) => t.key);
  assert.ok(!keys.includes("closed"));
  assert.ok(!keys.includes("new"));
  assert.ok(keys.includes("reviewing"));
  assert.equal(tabs.find((t) => t.key === "all")?.label, "งานค้างทั้งหมด");
});
