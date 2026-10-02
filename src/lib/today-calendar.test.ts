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
  // ใบที่ไม่มีรอบ (ข้อมูลเก่าก่อน migration) → ปั้นรอบเดียวจากหัวใบ key จึงลงท้ายด้วย r1
  assert.deepEqual(core(events.find((e) => e.key === "visit1r1")!), { key: "visit1r1", date: "2026-07-31", endDate: undefined, kind: "visit", label: "Notebook Dell · ช่างสมศักดิ์", href: "/maintenance/MV-2569-0001" });
  assert.deepEqual(core(events.find((e) => e.key === "pm2")!), { key: "pm2", date: "2026-08-01", endDate: undefined, kind: "pm", label: "Printer Canon", href: "/pm/task/PM-2569-0002" });
  assert.deepEqual(core(events.find((e) => e.key === "repair3")!), { key: "repair3", date: "2026-08-02", endDate: undefined, kind: "repair", label: "UPS APC · RP-2569-0003", href: "/repairs/RP-2569-0003" });
  // ใบยืมลิงก์ไปหน้าใบนั้นตรง ๆ ได้แล้ว (เดิมโยนไปหน้ารายการรวมให้ผู้ใช้ไปหาเอง)
  assert.deepEqual(core(events.find((e) => e.key === "loan4")!), { key: "loan4", date: "2026-08-01", endDate: "2026-08-03", kind: "loan", label: "สมชาย ใจดี · LN-2569-0004", href: "/loans/LN-2569-0004" });
  // href = /contracts/[contractNo] เสมอ (2569-09-23) — สัญญามีหน้าเต็มของตัวเองแล้ว ไม่ต้องผ่านหน้าร้าน
  assert.deepEqual(core(events.find((e) => e.key === "contract5")!), { key: "contract5", date: "2026-08-10", endDate: undefined, kind: "contract", label: "MA เครื่องพิมพ์ · CT-2569-0005", href: "/contracts/CT-2569-0005" });
});

test("detail: ทุกชนิดมีรายละเอียดสำหรับ popup", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetId: "11001005", assetLabel: "PC",
      technicianName: null, vendorName: null,
      rounds: [{ id: 9, roundNo: 1, visitDate: "2026-08-01", scheduledTime: "09:00", technicianName: "ช่างเอ" }],
    }],
  });
  assert.deepEqual(events[0].detail, [
    { label: "เลขที่ใบงาน", value: "MV-1" },
    { label: "อุปกรณ์", value: "11001005 · PC" },
    { label: "เวลานัด", value: "09:00" },
    { label: "ช่างรอบนี้", value: "ช่างเอ" },
  ]);
});

test("detail: ทิ้งแถวที่ไม่มีค่า ไม่โชว์ 'ช่าง: -'", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{ id: 1, visitNo: "MV-1", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null }],
  });
  assert.deepEqual(events[0].detail?.map((d) => d.label), ["เลขที่ใบงาน", "อุปกรณ์"]);
});

// ── 1 ใบงาน = หลายรอบ ────────────────────────────────────────────────────────

test("ใบที่ช่างมา 3 วัน → 3 event แยกวัน แต่ทุกจุดลิงก์กลับใบเดียวกัน", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 4, visitNo: "MV-2569-0004", visitDate: "2026-08-01", assetLabel: "Notebook Dell",
      technicianName: null, vendorName: null,
      rounds: [
        { id: 1, roundNo: 1, visitDate: "2026-08-01", scheduledTime: "09:00", technicianName: "สมศักดิ์", outcome: "hold", holdReason: "parts" },
        { id: 2, roundNo: 2, visitDate: "2026-08-03", scheduledTime: "10:00", technicianName: "สมชาย", outcome: "done" },
        { id: 3, roundNo: 3, visitDate: "2026-08-05", technicianName: "สมชาย", outcome: "done" },
      ],
    }],
  });
  assert.equal(events.length, 3);
  assert.deepEqual(events.map((e) => e.href), Array(3).fill("/maintenance/MV-2569-0004"));
  assert.deepEqual(events.map((e) => e.key), ["visit4r1", "visit4r2", "visit4r3"], "key ต้องไม่ซ้ำข้ามรอบ");
  assert.deepEqual(events.map((e) => e.date), ["2026-08-01", "2026-08-03", "2026-08-05"]);
});

test("ชิปในปฏิทินขึ้นเวลานำหน้า + บอกว่ารอบที่เท่าไรจากทั้งหมด", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 4, visitNo: "MV-4", visitDate: "2026-08-01", assetLabel: "Notebook", technicianName: null, vendorName: null,
      rounds: [
        { id: 1, roundNo: 1, visitDate: "2026-08-01", scheduledTime: "09:00", technicianName: "สมศักดิ์" },
        { id: 2, roundNo: 2, visitDate: "2026-08-03", scheduledTime: "10:00", technicianName: "สมชาย" },
      ],
    }],
  });
  assert.equal(events[0].label, "09:00 Notebook · สมศักดิ์ (รอบ 1/2)");
  assert.equal(events[1].label, "10:00 Notebook · สมชาย (รอบ 2/2)");
});

test("ใบรอบเดียวไม่ต้องขึ้น (รอบ 1/1) — รกเปล่า ๆ", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 5, visitNo: "MV-5", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [{ id: 1, roundNo: 1, visitDate: "2026-08-01", technicianName: "เอ" }],
    }],
  });
  assert.equal(e.label, "PC · เอ");
});

test("sortTime มาจากเวลานัด (ไม่มีก็ใช้เวลาเข้าจริง) — ปฏิทินเรียงตามคิวจริง", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 6, visitNo: "MV-6", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [
        { id: 1, roundNo: 1, visitDate: "2026-08-01", scheduledTime: "13:00" },
        { id: 2, roundNo: 2, visitDate: "2026-08-02", startTime: "08:15" },
        { id: 3, roundNo: 3, visitDate: "2026-08-03" },
      ],
    }],
  });
  assert.deepEqual(events.map((e) => e.sortTime), ["13:00", "08:15", null]);
});

test("รอบที่ค้างบอกเหตุผลใน popup — ไม่ต้องเปิดใบงานไปหา", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 7, visitNo: "MV-7", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [{ id: 1, roundNo: 1, visitDate: "2026-08-01", startTime: "09:00", endTime: "12:00", outcome: "hold", holdReason: "parts" }],
    }],
  });
  assert.equal(e.detail?.find((d) => d.label === "เข้า – ออก")?.value, "09:00 – 12:00");
  assert.equal(e.detail?.find((d) => d.label === "ผลของรอบนี้")?.value, "ค้างต่อ — ต้องมาอีกรอบ");
  assert.equal(e.detail?.find((d) => d.label === "ค้างเพราะ")?.value, "รออะไหล่");
});

test("ค้างเพราะ 'อื่นๆ' ใช้ข้อความที่พิมพ์เอง", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 8, visitNo: "MV-8", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [{ id: 1, roundNo: 1, visitDate: "2026-08-01", outcome: "hold", holdReason: "other", holdNote: "ไฟดับทั้งตึก" }],
    }],
  });
  assert.equal(e.detail?.find((d) => d.label === "ค้างเพราะ")?.value, "ไฟดับทั้งตึก");
});

test("เข้าแล้วยังไม่ออก ต้องบอกตรง ๆ ไม่ใช่ปล่อยว่าง", () => {
  const [e] = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 9, visitNo: "MV-9", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [{ id: 1, roundNo: 1, visitDate: "2026-08-01", startTime: "09:00" }],
    }],
  });
  assert.equal(e.detail?.find((d) => d.label === "เข้า – ออก")?.value, "09:00 (ยังไม่ออก)");
});

test("รอบมาไม่เรียงก็ต้องออกมาเรียงตาม roundNo", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    visits: [{
      id: 10, visitNo: "MV-10", visitDate: "2026-08-01", assetLabel: "PC", technicianName: null, vendorName: null,
      rounds: [
        { id: 2, roundNo: 2, visitDate: "2026-08-03" },
        { id: 1, roundNo: 1, visitDate: "2026-08-01" },
      ],
    }],
  });
  assert.deepEqual(events.map((e) => e.date), ["2026-08-01", "2026-08-03"]);
});

test("detail: ช่องว่างล้วนถือว่าไม่มีค่า", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    contracts: [{ id: 1, contractNo: "CT-1", title: "สัญญา", endDate: "2026-09-01", vendorId: 2, vendorName: "   " }],
  });
  assert.deepEqual(events[0].detail?.map((d) => d.label), ["เลขที่สัญญา", "ชื่อสัญญา"]);
});

test("buildTodayCalendarEvents: สัญญาไม่มี vendorId → href ยังไปหน้าสัญญาได้ปกติ (ไม่ผ่านหน้าร้านอีกต่อไป)", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    contracts: [{ id: 9, contractNo: "CT-9", title: "ไม่มี vendor", endDate: "2026-09-01", vendorId: null }],
  });
  assert.equal(events[0].href, "/contracts/CT-9");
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

test("ประกัน/ไลเซนส์: รวมกลุ่มต่อวัน ไม่ท่วมช่อง · เครื่องเดียวลิงก์ไปเครื่องนั้นตรง ๆ", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    warranties: [
      { id: 1, assetId: "11001001", assetLabel: "PC A", warrantyEnd: "2026-10-15T00:00:00.000Z" },
      { id: 2, assetId: "11001002", assetLabel: "PC B", warrantyEnd: "2026-10-15T00:00:00.000Z" },
      { id: 3, assetId: "11001003", assetLabel: "PC C", warrantyEnd: "2026-10-20T00:00:00.000Z" },
    ],
    licenses: [{ id: 9, name: "Office", publisher: "MS", expiryDate: "2026-10-15T00:00:00.000Z" }],
  });
  const w15 = events.find((e) => e.key === "warranty2026-10-15")!;
  assert.equal(w15.label, "ประกันหมด 2 เครื่อง");
  assert.equal(w15.href, "/alerts");
  assert.equal(w15.kind, "warranty");
  assert.equal(w15.detail?.length, 2);
  const w20 = events.find((e) => e.key === "warranty2026-10-20")!;
  assert.equal(w20.label, "ประกันหมด PC C");
  assert.equal(w20.href, "/assets/item/11001003");
  const l = events.find((e) => e.kind === "license")!;
  assert.equal(l.label, "ไลเซนส์หมด Office");
  assert.equal(l.href, "/software/9");
});

test("ประกันหมดพร้อมกันเกินเพดาน: popup ตัดรายการแล้วบอกจำนวนที่เหลือ", () => {
  const warranties = Array.from({ length: 14 }, (_, i) => ({ id: i, assetId: `A${i}`, assetLabel: `PC${i}`, warrantyEnd: "2026-10-15T00:00:00.000Z" }));
  const [e] = buildTodayCalendarEvents({ ...EMPTY, warranties });
  assert.equal(e.label, "ประกันหมด 14 เครื่อง");
  assert.equal(e.detail!.length, 11);
  assert.equal(e.detail![10].value, "…และอีก 4 รายการ");
});

test("C2.3: กำหนดส่งกราฟิก · สิ้นสุดโครงการ · SIM · แบต UPS map เป็น event พร้อมลิงก์ที่ถูก", () => {
  const events = buildTodayCalendarEvents({
    ...EMPTY,
    designs: [{ id: 5, requestNo: "DG-1", title: "โปสเตอร์", requesterName: "สมชาย", committedDueDate: "2026-10-20", status: "in_progress" }],
    projects: [{ id: 7, name: "ติดตั้ง Wi-Fi", endDate: "2026-10-31", status: "delayed", departmentName: "IT" }],
    sims: [{ key: "reg1", label: "0812345678", expiryDate: "2026-10-25", href: "/network/phone-directory", holder: "สมหญิง", source: "ทะเบียนซิม" }],
    batteries: [{ assetKey: "13050001", assetId: "13050001", assetLabel: "UPS A", nextBatteryChangeDate: "2026-10-22" }],
  });
  const by = (k: string) => events.find((e) => e.kind === k)!;
  assert.equal(by("design").href, "/design/5");
  assert.equal(by("design").statusLabel, "กำลังทำ");
  assert.equal(by("project").href, "/budget/projects/7");
  assert.equal(by("project").statusTone, "warn");
  assert.equal(by("sim").label, "SIM หมด 0812345678");
  assert.equal(by("battery").href, "/assets/item/13050001");
  assert.equal(new Set(events.map((e) => e.key)).size, 4);
});
