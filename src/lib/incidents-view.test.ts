import { test } from "node:test";
import assert from "node:assert/strict";
import {
  barScaleMinutes, DEFAULT_INCIDENT_SORT, groupIncidents, impactMinutesNow, incidentBar, incidentCalendar, incidentMonths, incidentOrigin, incidentOrigins,
  incidentState, matchesIncidentFocus, matchesIncidentQuery, nextStamps, orderIncidents, paginateIncidents, waitMinutesNow, type IncidentViewRow,
} from "./incidents-view";

const MIN = 60000;
const T0 = Date.UTC(2026, 9, 6, 3, 0); // 6 ต.ค. 2569 10:00 น. เวลาไทย
const NOW = T0 + 60 * MIN;

/** เหตุหนึ่งเหตุ: เวลาเป็นนาทีนับจาก det (null = ยังไม่บันทึก) */
function row(id: number, o: Partial<IncidentViewRow> & { act?: number | null; mit?: number | null; res?: number | null; det?: number } = {}): IncidentViewRow {
  const detMs = o.det ?? T0;
  const at = (m: number | null | undefined) => (m == null ? null : detMs + m * MIN);
  const dayKey = o.dayKey ?? "2026-10-06";
  return {
    id, category: "network", title: `เหตุ ${id}`, responsibility: "internal", vendorId: null, vendorName: null, requestId: null, requestNo: null,
    cause: null, note: null, detMs, actMs: at(o.act), mitMs: at(o.mit), resMs: at(o.res),
    dayKey, monthIndex: Number(dayKey.slice(0, 4)) * 12 + Number(dayKey.slice(5, 7)) - 1,
    detDate: "", detTime: "", detLabel: "", actLabel: null, mitLabel: null, resLabel: null, resDate: null, detIso: "", actIso: null, mitIso: null, resIso: null,
    ...Object.fromEntries(Object.entries(o).filter(([k]) => !["act", "mit", "res", "det"].includes(k))),
  };
}

test("สถานะ: ปกติแล้ว / ใช้ทางเลี่ยงอยู่ / กำลังขัดข้อง", () => {
  assert.equal(incidentState(row(1, { res: 30 })), "restored");
  assert.equal(incidentState(row(2, { mit: 10 })), "mitigated");
  assert.equal(incidentState(row(3)), "down");
});

test("ช่วงเวลา: ไม่มีทางเลี่ยงนับผู้ใช้เดือดร้อนถึงเวลาที่ระบบปกติ และไม่มีช่วงรอ", () => {
  const r = row(1, { act: 10, res: 30 });
  assert.equal(impactMinutesNow(r, NOW), 30);
  assert.equal(waitMinutesNow(r, NOW), null);
});

test("ช่วงเวลา: มีทางเลี่ยง แยกเป็นผู้ใช้เดือดร้อนกับรอผู้ให้บริการ", () => {
  const r = row(1, { act: 8, mit: 35, res: 260 });
  assert.equal(impactMinutesNow(r, NOW), 35);
  assert.equal(waitMinutesNow(r, NOW), 225);
});

test("เหตุที่ยังไม่จบนับถึงตอนนี้", () => {
  assert.equal(impactMinutesNow(row(1), NOW), 60); // ผู้ใช้ยังทำงานไม่ได้
  const mitigated = row(2, { act: 5, mit: 20 });
  assert.equal(impactMinutesNow(mitigated, NOW), 20); // หยุดนับเมื่อผู้ใช้ทำงานได้
  assert.equal(waitMinutesNow(mitigated, NOW), 40); // ระบบจริงยังไม่กลับมา
});

test("ต้นเหตุ: ภายนอกใช้ชื่อผู้ให้บริการ ไม่มีชื่อบอกว่าไม่ระบุ", () => {
  assert.equal(incidentOrigin({ responsibility: "external", vendorName: "ISP ก" }), "ISP ก");
  assert.equal(incidentOrigin({ responsibility: "external", vendorName: " " }), "ผู้ให้บริการภายนอก (ไม่ระบุชื่อ)");
  // ผู้ให้บริการที่ผูกไว้กับเหตุภายในไม่ใช่ต้นเหตุ
  assert.equal(incidentOrigin({ responsibility: "internal", vendorName: "ISP ก" }), "ภายในองค์กร");
  assert.equal(incidentOrigin({ responsibility: "undetermined", vendorName: null }), "ยังสรุปไม่ได้");
});

test("ตัวกรอง: ระบบ ต้นเหตุ เดือน มีเวลารอ ยังไม่บันทึกเวลาเริ่มลงมือ", () => {
  const a = row(1, { category: "cloud", responsibility: "external", vendorName: "ISP ก", act: 5, mit: 10, res: 40 });
  const b = row(2, { res: 20, dayKey: "2026-09-23" });
  assert.equal(matchesIncidentFocus(a, { by: "category", key: "cloud" }), true);
  assert.equal(matchesIncidentFocus(b, { by: "category", key: "cloud" }), false);
  assert.equal(matchesIncidentFocus(a, { by: "origin", name: "ISP ก" }), true);
  assert.equal(matchesIncidentFocus(b, { by: "month", index: 2026 * 12 + 8 }), true);
  assert.equal(matchesIncidentFocus(a, { by: "wait" }), true);
  assert.equal(matchesIncidentFocus(b, { by: "wait" }), false);
  assert.equal(matchesIncidentFocus(b, { by: "noAction" }), true);
  assert.equal(matchesIncidentFocus(a, { by: "noAction" }), false);
  assert.equal(matchesIncidentFocus(a, null), true);
});

test("ค้นหา: เรื่อง สาเหตุ ผู้ให้บริการ เลขคำร้อง ไม่สนตัวพิมพ์", () => {
  const r = row(1, { title: "เน็ตหลักขาด", cause: "สายไฟเบอร์ขาด", vendorName: "Network Co", requestNo: "RQ-20261005-0003" });
  assert.equal(matchesIncidentQuery(r, "ไฟเบอร์"), true);
  assert.equal(matchesIncidentQuery(r, "network co"), true);
  assert.equal(matchesIncidentQuery(r, "rq-2026"), true);
  assert.equal(matchesIncidentQuery(r, "  "), true);
  assert.equal(matchesIncidentQuery(r, "เซิร์ฟเวอร์"), false);
});

test("เรียง: ค่าที่ยังไม่มีอยู่ท้ายเสมอทั้งสองทิศ", () => {
  const rows = [row(1, { act: 30, res: 60 }), row(2, { res: 60 }), row(3, { act: 5, res: 60 })];
  assert.deepEqual(orderIncidents(rows, { key: "response", dir: -1 }, "none", NOW).map((r) => r.id), [1, 3, 2]);
  assert.deepEqual(orderIncidents(rows, { key: "response", dir: 1 }, "none", NOW).map((r) => r.id), [3, 1, 2]);
});

test("เรียงค่าเริ่มต้น: เหตุล่าสุดขึ้นก่อน", () => {
  const rows = [row(1, { det: T0 - 3 * 86400000 }), row(2, { det: T0 }), row(3, { det: T0 - 86400000 })];
  assert.deepEqual(orderIncidents(rows, DEFAULT_INCIDENT_SORT, "none", NOW).map((r) => r.id), [2, 3, 1]);
});

test("จัดกลุ่ม: กลุ่มใหญ่ขึ้นก่อน และหัวกลุ่มบอกยอดจริงแม้ถูกตัดข้ามหน้า", () => {
  const rows = [row(1, { category: "cloud" }), row(2), row(3), row(4)];
  const ordered = orderIncidents(rows, DEFAULT_INCIDENT_SORT, "category", NOW);
  assert.deepEqual(ordered.map((r) => r.category), ["network", "network", "network", "cloud"]);
  const page = paginateIncidents(ordered, 1, 2);
  const groups = groupIncidents(page.rows, ordered, "category");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].key, "Network");
  assert.equal(groups[0].total, 3); // ในหน้ามี 2 แต่ทั้งกลุ่มมี 3
  assert.equal(groups[0].rows.length, 2);
});

test("แบ่งหน้า: เลขหน้าที่เกินช่วงถูกดึงกลับ", () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(i + 1));
  const p = paginateIncidents(rows, 9, 25);
  assert.deepEqual([p.page, p.pages, p.from, p.to, p.rows.length], [2, 2, 26, 30, 5]);
  assert.deepEqual(paginateIncidents([], 1, 25), { page: 1, pages: 1, from: 0, to: 0, rows: [] });
});

test("แถบเวลา: สัดส่วนสองช่วงรวมกันเป็น 1 และขีดเริ่มลงมืออยู่ในช่วงผู้ใช้เดือดร้อน", () => {
  const r = row(1, { act: 8, mit: 40, res: 200 });
  const b = incidentBar(r, NOW, 400);
  assert.equal(b.width, 0.5);
  assert.equal(b.impact, 0.2);
  assert.equal(b.wait, 0.8);
  assert.equal(b.actionAt, 20);
  assert.equal(b.state, "restored");
});

test("แถบเวลา: เหตุที่ยังไม่จบยาวเต็มช่อง และไม่ถูกใช้เป็นสเกลของหน้า", () => {
  const live = row(1, { det: T0 - 5 * 86400000 });
  const done = row(2, { act: 5, res: 90 });
  assert.equal(barScaleMinutes([live, done], NOW), 90);
  assert.equal(incidentBar(live, NOW, 90).width, 1);
  assert.equal(incidentBar(live, NOW, 90).actionAt, null);
  assert.equal(incidentBar(done, NOW, 90).width, 1);
  assert.equal(barScaleMinutes([live], NOW), 1); // ไม่มีเหตุที่จบแล้ว ก็ไม่หารด้วยศูนย์
});

test("ปฏิทิน: 53 สัปดาห์ จบในสัปดาห์ของวันนี้ วันหลังจากวันนี้เป็นอนาคต", () => {
  const days = incidentCalendar([], "2026-10-06", NOW); // วันอังคาร
  assert.equal(days.length, 53 * 7);
  assert.equal(days[52 * 7].key, "2026-10-05"); // จันทร์ของสัปดาห์นี้
  assert.equal(days[52 * 7 + 1].key, "2026-10-06");
  assert.equal(days[52 * 7 + 1].level, 0);
  assert.equal(days[52 * 7 + 2].level, "future");
  assert.equal(days[0].key, "2025-10-06");
});

test("ปฏิทิน: ระดับสีตามเวลาที่ผู้ใช้เดือดร้อนนานสุดของวัน และวันมีเหตุค้างเป็น open", () => {
  const rows = [
    row(1, { dayKey: "2026-09-23", res: 20 }),
    row(2, { dayKey: "2026-09-24", res: 45 }),
    row(3, { dayKey: "2026-09-24", res: 10 }),
    row(4, { dayKey: "2026-09-25", mit: 150, res: 400 }),
    row(5, { dayKey: "2026-10-06" }),
  ];
  const byKey = new Map(incidentCalendar(rows, "2026-10-06", NOW).map((d) => [d.key, d]));
  assert.equal(byKey.get("2026-09-23")?.level, 1);
  assert.equal(byKey.get("2026-09-24")?.level, 2);
  assert.equal(byKey.get("2026-09-24")?.count, 2);
  assert.equal(byKey.get("2026-09-25")?.level, 3);
  assert.equal(byKey.get("2026-10-06")?.level, "open");
});

test("12 เดือนล่าสุด นับเหตุรายเดือน เดือนที่ไม่มีเป็น 0", () => {
  const months = incidentMonths([row(1, { dayKey: "2026-09-23" }), row(2, { dayKey: "2026-09-02" })], "2026-10-06");
  assert.equal(months.length, 12);
  assert.equal(months[11].index, 2026 * 12 + 9);
  assert.equal(months[10].count, 2);
  assert.equal(months[0].index, 2025 * 12 + 10);
  assert.equal(months[0].count, 0);
});

test("ต้นเหตุ: รวมครั้งและเวลา เหตุที่ยังไม่จบไม่ถูกนับเวลา", () => {
  const rows = [
    row(1, { responsibility: "external", vendorName: "ISP ก", act: 5, mit: 30, res: 200 }),
    row(2, { responsibility: "external", vendorName: "ISP ก", act: 5, res: 40 }),
    row(3, { responsibility: "external", vendorName: "ISP ก", act: 5 }), // ยังไม่จบ
    row(4, { responsibility: "undetermined", res: 15 }),
  ];
  const o = incidentOrigins(rows);
  assert.deepEqual(o[0], { name: "ISP ก", count: 3, waitMinutes: 170, impactMinutes: 70, undetermined: false });
  assert.equal(o[1].undetermined, true);
});

test("ลงเวลาจุดถัดไป: ต้องเริ่มลงมือก่อน จบแล้วไม่มีให้ลง", () => {
  assert.deepEqual(nextStamps({ actMs: null, mitMs: null, resMs: null }), ["actionStartedAt"]);
  assert.deepEqual(nextStamps({ actMs: 1, mitMs: null, resMs: null }), ["mitigatedAt", "restoredAt"]);
  assert.deepEqual(nextStamps({ actMs: 1, mitMs: 2, resMs: null }), ["restoredAt"]);
  assert.deepEqual(nextStamps({ actMs: null, mitMs: null, resMs: 3 }), []);
});
