import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PM_PUBLIC_TOKEN_RE, ageText, cleanValue, fiscalYearCells, inspectionVerdict, publicDeviceTitle, scannedDeviceLabel, toServiceEntries,
  type PublicRepair, type PublicVisit,
} from "./pm-public-view.pure";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

test("cleanValue: ค่าว่างหรือมีแต่ขีดถือว่าไม่มีข้อมูล", () => {
  assert.equal(cleanValue("--"), null);
  assert.equal(cleanValue(" - "), null);
  assert.equal(cleanValue(""), null);
  assert.equal(cleanValue(null), null);
  assert.equal(cleanValue(" AJFF-193 "), "AJFF-193");
});

test("publicDeviceTitle: ชื่อเครื่อง → ยี่ห้อ + รุ่น → รหัสเครื่อง", () => {
  assert.equal(publicDeviceTitle({ deviceName: "PC-40-05", brand: "ASUS", series: null, assetId: "14001005" }), "PC-40-05");
  assert.equal(publicDeviceTitle({ deviceName: null, brand: "ZKTeco", series: "MultiBio 800", assetId: "1002" }), "ZKTeco MultiBio 800");
  assert.equal(publicDeviceTitle({ deviceName: "", brand: "Canon", series: "--", assetId: "14068" }), "Canon");
  assert.equal(publicDeviceTitle({ deviceName: null, brand: null, series: null, assetId: "1002" }), "1002");
});

test("scannedDeviceLabel: ไม่พิมพ์รหัสซ้ำสองรอบเมื่อเครื่องไม่มีทั้งชื่อและรุ่น", () => {
  assert.equal(scannedDeviceLabel({ deviceName: "PC-40-05", brand: null, series: null, assetId: "14001005" }), "PC-40-05 · รหัส 14001005");
  assert.equal(scannedDeviceLabel({ deviceName: null, brand: null, series: null, assetId: "1002" }), "รหัส 1002");
});

test("PM_PUBLIC_TOKEN_RE: รับเฉพาะ Crockford base32 8 ตัว", () => {
  assert.ok(PM_PUBLIC_TOKEN_RE.test("7ZGGT25P"));
  assert.ok(!PM_PUBLIC_TOKEN_RE.test("7ZGGT25"));
  assert.ok(!PM_PUBLIC_TOKEN_RE.test("7ZGGT25I")); // I ไม่อยู่ในชุดอักษร
  assert.ok(!PM_PUBLIC_TOKEN_RE.test("7zggt25p"));
  assert.ok(!PM_PUBLIC_TOKEN_RE.test("7ZGGT25P/x"));
});

test("fiscalYearCells: 5 ช่อง เก่า → ใหม่ ปีงบปัจจุบันอยู่ขวาสุด ปีที่ไม่มีบันทึกเป็น none", () => {
  const cells = fiscalYearCells([{ fiscalYear: 2569, result: "ไม่ผ่าน" }, { fiscalYear: 2568, result: "ผ่าน" }, { fiscalYear: 2567, result: null }], 2570);
  assert.deepEqual(cells.map((c) => c.year), [2566, 2567, 2568, 2569, 2570]);
  assert.deepEqual(cells.map((c) => c.kind), ["none", "unknown", "pass", "fail", "none"]);
  assert.deepEqual(cells.map((c) => c.current), [false, false, false, false, true]);
});

test("fiscalYearCells: ไม่มีบันทึกเลยได้ช่อง none ทั้งแถว", () => {
  assert.ok(fiscalYearCells([], 2570).every((c) => c.kind === "none"));
});

test("inspectionVerdict: ตรวจปีงบนี้แล้ว / เคยตรวจปีก่อน / ไม่เคยมีบันทึก", () => {
  const recs = [{ fiscalYear: 2568, result: "ผ่าน" }, { fiscalYear: 2569, result: "ไม่ผ่าน" }];
  assert.deepEqual(inspectionVerdict([...recs, { fiscalYear: 2570, result: "ผ่าน" }], 2570), { state: "current", record: { fiscalYear: 2570, result: "ผ่าน" } });
  assert.deepEqual(inspectionVerdict(recs, 2570), { state: "previous", record: { fiscalYear: 2569, result: "ไม่ผ่าน" } });
  assert.deepEqual(inspectionVerdict([], 2570), { state: "never" });
});

const repair = (over: Partial<PublicRepair>): PublicRepair => ({
  ticketNo: "RP-1", type: "internal", status: "returned", symptom: null, sentDate: null, returnedDate: null, createdAt: d("2026-01-01"), ...over,
});
const visit = (over: Partial<PublicVisit>): PublicVisit => ({
  visitNo: "MV-1", kind: "preventive", status: "completed", visitDate: d("2026-01-01"), completedDate: null, workSummary: null, ...over,
});

test("toServiceEntries: ใบที่ยกเลิกไม่ขึ้นหน้าสาธารณะ", () => {
  const out = toServiceEntries(
    [repair({ ticketNo: "A", status: "cancelled", symptom: "พัง" }), repair({ ticketNo: "B", symptom: "พาวเวอร์ซัพพลายเสีย" })],
    [visit({ visitNo: "C", status: "cancelled" })],
  );
  assert.deepEqual(out.map((e) => e.key), ["r-B"]);
  assert.equal(out[0].statusLabel, "รับคืนแล้ว");
  assert.equal(out[0].state, "done");
});

test("toServiceEntries: รวมใบซ่อมกับใบช่าง ใหม่อยู่บน ใช้วันจบงานก่อนวันเปิด", () => {
  const out = toServiceEntries(
    [repair({ ticketNo: "A", status: "in_progress", createdAt: d("2026-09-14") })],
    [visit({ visitNo: "B", visitDate: d("2026-03-01"), completedDate: d("2026-03-02") }), visit({ visitNo: "C", status: "open", kind: "corrective", visitDate: d("2026-10-01") })],
  );
  assert.deepEqual(out.map((e) => e.key), ["v-C", "r-A", "v-B"]);
  assert.deepEqual(out.map((e) => e.state), ["open", "open", "done"]);
  assert.equal(out[0].heading, "ช่างเข้าซ่อม");
  assert.equal(out[2].date.getTime(), d("2026-03-02").getTime());
});

test("toServiceEntries: ตัดที่จำนวนสูงสุด", () => {
  const many = Array.from({ length: 14 }, (_, i) => repair({ ticketNo: `R${i}`, createdAt: d(`2026-01-${String(i + 1).padStart(2, "0")}`) }));
  assert.equal(toServiceEntries(many, []).length, 10);
});

test("ageText: เดือนล้วนเมื่อยังไม่ครบปี และไม่ติดลบ", () => {
  assert.equal(ageText(d("2025-08-31"), d("2026-10-07")), "1 ปี 1 เดือน");
  assert.equal(ageText(d("2026-08-11"), d("2026-10-07")), "1 เดือน");
  assert.equal(ageText(d("2027-01-01"), d("2026-10-07")), "0 เดือน");
  assert.equal(ageText(null, d("2026-10-07")), null);
});
