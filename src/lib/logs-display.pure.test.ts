import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupLogRows, humanizeLogSummary, isoDateLabelTh, logItemDetail, logTag, periodLabelTh, showLogRef, type LogLike } from "./logs-display.pure";
import { isoDaysBack, logRangeBounds, logRangeLabel, parseLogRange } from "./logs-filter";

const day = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
let seq = 0;
const row = (p: Partial<LogLike>): LogLike => ({
  id: ++seq, entity: "software", entityId: 15, entityRef: null, action: "update", summary: "", byEmail: "a@x", createdAt: "2026-11-06T02:16:00Z", ...p,
});

describe("humanizeLogSummary (แถวเก่า)", () => {
  it("KPI: คีย์ช่องเป็นชื่อไทย งวดเป็น พ.ศ.", () => {
    assert.equal(
      humanizeLogSummary({ entity: "kpi", summary: "กรอกผล การจัดการมัลแวร์ที่ตรวจพบ งวด 2026-10 · ช่อง handled: ว่าง → 12" }),
      "กรอกผล การจัดการมัลแวร์ที่ตรวจพบ งวด ต.ค. 2569 · ช่อง “จัดการได้”: ว่าง → 12",
    );
    assert.equal(humanizeLogSummary({ entity: "kpi", summary: "ล็อกงวด 2026-9 · ค่าที่รายงาน 100" }), "ล็อกงวด ก.ย. 2569 · ค่าที่รายงาน 100");
  });
  it("KPI: คีย์ที่ไม่รู้จักคงเดิม", () => {
    assert.equal(humanizeLogSummary({ entity: "kpi", summary: "ช่อง foo: 1 → 2" }), "ช่อง foo: 1 → 2");
  });
  it("งานกราฟิก: สถานะ enum และวันที่ยืนยันส่ง", () => {
    assert.equal(humanizeLogSummary({ entity: "design_request", summary: 'เปลี่ยนสถานะ "ก" เป็น in_progress' }), 'เปลี่ยนสถานะ "ก" เป็น “กำลังทำ”');
    assert.equal(humanizeLogSummary({ entity: "design_request", summary: 'รับงาน "ก" ยืนยันส่ง 2026-11-06' }), 'รับงาน "ก" ยืนยันส่ง 6 พ.ย. 2569');
  });
  it("ยืม-คืน: สภาพเครื่อง", () => {
    assert.equal(humanizeLogSummary({ entity: "loan", summary: "รับเครื่องคืนจาก ก สภาพ good" }), "รับเครื่องคืนจาก ก สภาพสมบูรณ์");
  });
  it("entity อื่นไม่แตะ แม้มีคำคล้ายกัน", () => {
    assert.equal(humanizeLogSummary({ entity: "asset", summary: "สภาพ good" }), "สภาพ good");
    assert.equal(humanizeLogSummary({ entity: "asset", summary: null }), "");
  });
});

describe("ป้ายและเลขอ้างอิง", () => {
  it("logTag แยกล็อกงวด ล็อกอินไม่สำเร็จ และหน้าสาธารณะ", () => {
    assert.equal(logTag({ entity: "kpi", action: "update", summary: "ล็อกงวด ต.ค. 2569" }), "lock");
    assert.equal(logTag({ entity: "kpi", action: "update", summary: "ปลดล็อกงวด ต.ค. 2569" }), "lock");
    assert.equal(logTag({ entity: "kpi", action: "update", summary: "กรอกผล" }), "update");
    assert.equal(logTag({ entity: "login_fail", action: "view", summary: "" }), "login");
    assert.equal(logTag({ entity: "track_lookup", action: "view", summary: "" }), "public");
  });
  it("showLogRef ซ่อนเมื่อซ้ำกับข้อความหรือเป็นงวดของ KPI", () => {
    assert.equal(showLogRef({ entity: "employee", entityRef: "สมชาย", summary: 'เพิ่มพนักงาน "สมชาย"' }), false);
    assert.equal(showLogRef({ entity: "kpi", entityRef: "2026-10", summary: "ล็อกงวด ต.ค. 2569" }), false);
    assert.equal(showLogRef({ entity: "loan", entityRef: "LN-2569-0005", summary: "อนุมัติคำขอยืม" }), true);
    assert.equal(showLogRef({ entity: "loan", entityRef: null, summary: "x" }), false);
  });
  it("logItemDetail ใช้ส่วนหลัง ': ' ก่อน แล้วค่อยเลขอ้างอิง", () => {
    assert.equal(logItemDetail({ summary: "เพิ่มที่นั่งที่บันทึกมือ: สนธิ ยิ่งยวด", entityRef: "PEAK Account" }), "สนธิ ยิ่งยวด");
    assert.equal(logItemDetail({ summary: "ลบถาวรจากถังขยะ", entityRef: "15013" }), "15013");
    assert.equal(logItemDetail({ summary: "ลบถาวรจากถังขยะ", entityRef: null }), null);
  });
  it("วันที่และงวดเป็น พ.ศ.", () => {
    assert.equal(periodLabelTh(2026, 1), "ม.ค. 2569");
    assert.equal(periodLabelTh(2026, 12), "ธ.ค. 2569");
    assert.equal(isoDateLabelTh("2026-11-06"), "6 พ.ย. 2569");
    assert.equal(isoDateLabelTh("ไม่ใช่วันที่"), "ไม่ใช่วันที่");
  });
});

describe("groupLogRows", () => {
  it("รวมแถวติดกันของคนเดียว เรื่องเดียว ตั้งแต่ 3 แถว — รายการย่อยต่างกันได้", () => {
    const rows = [1, 2, 3, 4].map((i) => row({ summary: `เพิ่มที่นั่งที่บันทึกมือ: คน${i}`, createdAt: `2026-11-06T02:16:0${i}Z` })).reverse();
    const g = groupLogRows(rows, day);
    assert.equal(g.length, 1);
    assert.equal(g[0].length, 4);
  });
  it("ลบถาวรหลายชิ้น (คนละ entityId) รวมกันได้", () => {
    const rows = [3, 4, 5].map((id) => row({ entity: "signage_media", entityId: id, action: "delete", summary: `ลบถาวรจากถังขยะ: สื่อ${id}` }));
    assert.equal(groupLogRows(rows, day).length, 1);
  });
  it("2 แถวไม่รวม · ต่างผู้ทำไม่รวม · ไม่มีผู้ทำไม่รวม", () => {
    assert.equal(groupLogRows([row({ summary: "ก" }), row({ summary: "ก" })], day).length, 2);
    assert.equal(groupLogRows([row({ summary: "ก" }), row({ summary: "ก", byEmail: "b@x" }), row({ summary: "ก" })], day).length, 3);
    assert.equal(groupLogRows([1, 2, 3].map(() => row({ entity: "track_lookup", action: "view", byEmail: null })), day).length, 3);
  });
  it("ห่างกันเกิน 10 นาทีแยกกลุ่ม", () => {
    const rows = [
      row({ summary: "ก", createdAt: "2026-11-06T03:00:00Z" }), row({ summary: "ก", createdAt: "2026-11-06T02:59:00Z" }), row({ summary: "ก", createdAt: "2026-11-06T02:58:00Z" }),
      row({ summary: "ก", createdAt: "2026-11-06T02:40:00Z" }),
    ];
    const g = groupLogRows(rows, day);
    assert.deepEqual(g.map((x) => x.length), [3, 1]);
  });
  it("ข้ามวัน (ตามเวลาไทย) แยกกลุ่ม แม้ห่างไม่ถึง 10 นาที", () => {
    // 17:01Z = 00:01 ของวันถัดไปเวลาไทย · 16:58Z = 23:58
    const rows = [
      row({ summary: "ก", createdAt: "2026-11-05T17:01:00Z" }), row({ summary: "ก", createdAt: "2026-11-05T16:59:00Z" }),
      row({ summary: "ก", createdAt: "2026-11-05T16:58:00Z" }), row({ summary: "ก", createdAt: "2026-11-05T16:57:00Z" }),
    ];
    assert.deepEqual(groupLogRows(rows, day).map((x) => x.length), [1, 3]);
  });
});

describe("ช่วงเวลาของ /logs", () => {
  const now = new Date("2026-11-06T09:00:00Z");
  it("ค่าเริ่มต้น 3 เดือน · ?months= ของลิงก์เก่าแปลงได้", () => {
    assert.deepEqual(parseLogRange({}), { key: "3m" });
    assert.deepEqual(parseLogRange({ months: "12" }), { key: "1y" });
    assert.deepEqual(parseLogRange({ months: "1" }), { key: "30d" });
    assert.deepEqual(parseLogRange({ range: "7d", months: "12" }), { key: "7d" });
  });
  it("กำหนดช่วง: วันที่ผิดรูปแบบทิ้ง ไม่มีวันเลย = ค่าเริ่มต้น กรอกกลับด้านสลับให้", () => {
    assert.deepEqual(parseLogRange({ range: "custom", from: "x" }), { key: "3m" });
    assert.deepEqual(parseLogRange({ range: "custom", from: "2026-11-06", to: "2026-10-01" }), { key: "custom", from: "2026-10-01", to: "2026-11-06" });
  });
  it("วันนี้/7 วัน เริ่มเที่ยงคืนเวลาไทย", () => {
    assert.equal(logRangeBounds({ key: "today" }, "2026-11-06", now).gte.toISOString(), "2026-11-05T17:00:00.000Z");
    assert.equal(logRangeBounds({ key: "7d" }, "2026-11-06", now).gte.toISOString(), "2026-10-30T17:00:00.000Z");
  });
  it("กำหนดช่วงรวมวันสิ้นสุดทั้งวัน", () => {
    const b = logRangeBounds({ key: "custom", from: "2026-10-01", to: "2026-11-06" }, "2026-11-06", now);
    assert.equal(b.gte.toISOString(), "2026-09-30T17:00:00.000Z");
    assert.equal(b.lt?.toISOString(), "2026-11-06T17:00:00.000Z");
  });
  it("ข้อความใต้หัวเรื่อง", () => {
    assert.equal(logRangeLabel({ key: "3m" }), "ย้อนหลัง 3 เดือน");
    assert.equal(logRangeLabel({ key: "today" }), "วันนี้");
    assert.equal(logRangeLabel({ key: "custom", from: "2026-10-01", to: "2026-11-06" }), "1 ต.ค. 2569 – 6 พ.ย. 2569");
    assert.equal(isoDaysBack("2026-03-01", 1), "2026-02-28");
  });
});
