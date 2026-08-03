import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTodayCalendarEvents, type TodayCalendarSources } from "./today-calendar";

const EMPTY: TodayCalendarSources = { visits: [], pm: [], repairs: [], loans: [], contracts: [] };

test("buildTodayCalendarEvents: ทุกแหล่งว่าง → คืน array ว่าง", () => {
  assert.deepEqual(buildTodayCalendarEvents(EMPTY), []);
});

test("buildTodayCalendarEvents: map ทั้ง 5 แหล่งครบ พร้อม key/kind/href ที่ถูกต้อง", () => {
  const events = buildTodayCalendarEvents({
    visits: [{ id: 1, visitNo: "MV-2569-0001", visitDate: "2026-07-31", assetLabel: "Notebook Dell", technicianName: "ช่างสมศักดิ์", vendorName: null }],
    pm: [{ id: 2, pmNo: "PM-2569-0002", dueDate: "2026-08-01", deviceName: "Printer Canon" }],
    repairs: [{ id: 3, ticketNo: "RP-2569-0003", expectedReturn: "2026-08-02", assetLabel: "UPS APC" }],
    loans: [{ id: 4, loanNo: "LN-2569-0004", startDate: "2026-08-01", endDate: "2026-08-03", borrowerLabel: "สมชาย ใจดี" }],
    contracts: [{ id: 5, contractNo: "CT-2569-0005", title: "MA เครื่องพิมพ์", endDate: "2026-08-10", vendorId: 7 }],
  });
  assert.equal(events.length, 5);
  const core = ({ key, date, endDate, kind, label, href }: (typeof events)[number]) => ({ key, date, endDate, kind, label, href });
  assert.deepEqual(core(events.find((e) => e.key === "visit1")!), { key: "visit1", date: "2026-07-31", endDate: undefined, kind: "visit", label: "Notebook Dell · ช่างสมศักดิ์", href: "/maintenance/MV-2569-0001" });
  assert.deepEqual(core(events.find((e) => e.key === "pm2")!), { key: "pm2", date: "2026-08-01", endDate: undefined, kind: "pm", label: "Printer Canon", href: "/pm" });
  assert.deepEqual(core(events.find((e) => e.key === "repair3")!), { key: "repair3", date: "2026-08-02", endDate: undefined, kind: "repair", label: "RP-2569-0003 · UPS APC", href: "/repairs/RP-2569-0003" });
  // ใบยืมลิงก์ไปหน้าใบนั้นตรง ๆ ได้แล้ว (เดิมโยนไปหน้ารายการรวมให้ผู้ใช้ไปหาเอง)
  assert.deepEqual(core(events.find((e) => e.key === "loan4")!), { key: "loan4", date: "2026-08-01", endDate: "2026-08-03", kind: "loan", label: "LN-2569-0004 · สมชาย ใจดี", href: "/loans/LN-2569-0004" });
  assert.deepEqual(core(events.find((e) => e.key === "contract5")!), { key: "contract5", date: "2026-08-10", endDate: undefined, kind: "contract", label: "CT-2569-0005 · MA เครื่องพิมพ์", href: "/contracts/7" });
});

test("detail: ทุกชนิดมีรายละเอียดสำหรับ popup", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetId: "11001005", assetLabel: "PC", technicianName: "ช่างเอ", vendorName: null }],
  });
  assert.deepEqual(events[0].detail, [
    { label: "เลขที่ใบงาน", value: "MV-1" },
    { label: "อุปกรณ์", value: "11001005 · PC" },
    { label: "ช่าง / ร้าน", value: "ช่างเอ" },
  ]);
});

test("detail: ทิ้งแถวที่ไม่มีค่า ไม่โชว์ 'ช่าง: -'", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null }],
  });
  assert.deepEqual(events[0].detail?.map((d) => d.label), ["เลขที่ใบงาน", "อุปกรณ์"]);
});

test("detail: ช่องว่างล้วนถือว่าไม่มีค่า", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    contracts: [{ id: 1, contractNo: "CT-1", title: "สัญญา", endDate: "2026-09-01", vendorId: 2, vendorName: "   " }],
  });
  assert.deepEqual(events[0].detail?.map((d) => d.label), ["เลขที่สัญญา", "ชื่อสัญญา"]);
});

test("buildTodayCalendarEvents: สัญญาไม่มี vendorId → href กลับไปหน้ารายการ", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    contracts: [{ id: 9, contractNo: "CT-9", title: "ไม่มี vendor", endDate: "2026-09-01", vendorId: null }],
  });
  assert.equal(events[0].href, "/contracts");
});

test("buildTodayCalendarEvents: label ของ visit fallback vendorName เมื่อไม่มี technicianName", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: "ร้าน ABC" }],
  });
  assert.equal(events[0].label, "PC · ร้าน ABC");
});

test("buildTodayCalendarEvents: label ของ visit fallback ไม่ระบุช่าง เมื่อไม่มีทั้งคู่", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null }],
  });
  assert.equal(events[0].label, "PC · ไม่ระบุช่าง");
});

test("buildTodayCalendarEvents: ยืมข้ามหลายวันมี endDate ติดมาด้วย (event เดียว ไม่ใช่หลาย event)", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    loans: [{ id: 1, loanNo: "LN-1", startDate: "2026-08-01", endDate: "2026-08-05", borrowerLabel: "ทดสอบ" }],
  });
  assert.equal(events.length, 1);
  assert.equal(events[0].date, "2026-08-01");
  assert.equal(events[0].endDate, "2026-08-05");
});
