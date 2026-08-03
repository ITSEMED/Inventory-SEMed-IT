import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTodayCalendarEvents, daysSince, type TodayCalendarSources } from "./today-calendar";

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

// ── ข้อมูลใน popup ────────────────────────────────────────────────────────────

const NOW = new Date("2026-08-03T10:00:00.000Z");

test("สถานะจริงของงานถูกแปลเป็นไทย + โทน — คนละเรื่องกับป้าย เลยกำหนด/วันนี้", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    repairs: [{ id: 1, ticketNo: "RP-1", expectedReturn: "2026-08-05", assetLabel: "PC", status: "in_progress" }],
  }, NOW);
  assert.equal(e.statusLabel, "กำลังซ่อม");
  assert.equal(e.statusTone, "warn");
});

test("สถานะที่ระบบไม่รู้จักต้องไม่ทำให้พัง — ปล่อยว่างดีกว่าโชว์ค่าดิบ", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    repairs: [{ id: 1, ticketNo: "RP-1", expectedReturn: "2026-08-05", assetLabel: "PC", status: "อะไรไม่รู้" }],
  }, NOW);
  assert.equal(e.statusLabel, undefined);
});

test("ใบซ่อมบอกจำนวนวันที่ของออกจากตึกไปแล้ว", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    repairs: [{ id: 1, ticketNo: "RP-1", expectedReturn: "2026-08-10", assetLabel: "PC", sentDate: "2026-07-26" }],
  }, NOW);
  assert.equal(e.detail?.find((d) => d.label === "ส่งเมื่อ")?.value, "2026-07-26 (8 วันแล้ว)");
});

test("daysSince: วันในอนาคตไม่นับเป็นจำนวนวันติดลบ", () => {
  assert.equal(daysSince("2026-08-10", NOW), null);
  assert.equal(daysSince(null, NOW), null);
  assert.equal(daysSince("ไม่ใช่วันที่", NOW), null);
  assert.equal(daysSince("2026-08-03", NOW), 0);
});

test("เบอร์โทรถูกทำเครื่องหมายเป็น phone เพื่อให้กดโทรได้", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-05", assetLabel: "PC", technicianName: null, vendorName: "ร้าน ก", vendorPhone: "02-123-4567" }],
  }, NOW);
  assert.equal(e.detail?.find((d) => d.label === "เบอร์ร้าน")?.kind, "phone");
});

test("ข้อความยาวถูกทำเครื่องหมายเป็น long เพื่อให้ตัด 2 บรรทัด", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    repairs: [{ id: 1, ticketNo: "RP-1", expectedReturn: "2026-08-05", assetLabel: "PC", symptom: "เปิดไม่ติด" }],
  }, NOW);
  assert.equal(e.detail?.find((d) => d.label === "อาการ")?.kind, "long");
});

test("ลิงก์ไปหน้าอุปกรณ์ผูกกับเลขครุภัณฑ์ · ไม่มีเครื่องผูกก็ไม่มีลิงก์ (PM นอกทะเบียน)", () => {
  const [withAsset] = buildTodayCalendarEvents({
    ...EMPTY, pm: [{ id: 1, pmNo: "PM-1", dueDate: "2026-08-05", deviceName: "Printer", assetKey: "11001005" }],
  }, NOW);
  assert.equal(withAsset.assetHref, "/assets/item/11001005");
  const [without] = buildTodayCalendarEvents({
    ...EMPTY, pm: [{ id: 2, pmNo: "PM-2", dueDate: "2026-08-05", deviceName: "Printer" }],
  }, NOW);
  assert.equal(without.assetHref, undefined);
});

test("สัญญา: สถานะที่มีความหมายคือ ต่ออัตโนมัติ หรือ ต้องต่อเอง", () => {
  const mk = (autoRenew?: boolean) => buildTodayCalendarEvents({
    ...EMPTY, contracts: [{ id: 1, contractNo: "CT-1", title: "MA", endDate: "2026-09-01", vendorId: null, autoRenew }],
  }, NOW)[0];
  assert.equal(mk(true).statusLabel, "ต่ออัตโนมัติ");
  assert.equal(mk(false).statusLabel, "ต้องต่อเอง");
  assert.equal(mk(undefined).statusLabel, undefined, "ไม่ส่งค่ามา = ไม่เดา");
});

test("ไม่มีข้อมูลราคาหลุดเข้า popup ไม่ว่าชนิดไหน", () => {
  const events = buildTodayCalendarEvents({
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-05", assetLabel: "PC", technicianName: "ช่าง", vendorName: null }],
    pm: [{ id: 2, pmNo: "PM-1", dueDate: "2026-08-05", deviceName: "Printer" }],
    repairs: [{ id: 3, ticketNo: "RP-1", expectedReturn: "2026-08-05", assetLabel: "UPS" }],
    loans: [{ id: 4, loanNo: "LN-1", startDate: "2026-08-01", endDate: "2026-08-05", borrowerLabel: "ก" }],
    contracts: [{ id: 5, contractNo: "CT-1", title: "MA", endDate: "2026-09-01", vendorId: null }],
  }, NOW);
  const labels = events.flatMap((e) => e.detail ?? []).map((d) => d.label);
  for (const banned of ["ค่าซ่อม", "ค่าแรง", "ค่าอะไหล่", "มูลค่า", "ราคา"]) {
    assert.ok(!labels.some((l) => l.includes(banned)), `ต้องไม่มีบรรทัด "${banned}" ใน popup`);
  }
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
