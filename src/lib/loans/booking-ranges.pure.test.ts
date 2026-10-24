import { test } from "node:test";
import assert from "node:assert/strict";
import { upcomingBookings, overlapping, isBookedOn, formatRangeTH, suggestFreeWindow, addDaysISO } from "./booking-ranges.pure";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`); // ค่าแบบเดียวกับคอลัมน์ @db.Date ที่ Prisma คืนมา

test("upcomingBookings: ตัดคิวที่จบก่อนวันนี้ เรียงตามวันเริ่ม รวมช่วงที่ซ้อนหรือต่อกัน", () => {
  const got = upcomingBookings([
    { startDate: d("2026-11-04"), endDate: d("2026-11-06") },
    { startDate: d("2026-10-20"), endDate: d("2026-10-23") }, // จบเมื่อวาน — ตัดทิ้ง
    { startDate: d("2026-10-28"), endDate: d("2026-10-30") },
    { startDate: d("2026-10-31"), endDate: d("2026-11-01") }, // ต่อจาก 30 ต.ค. พอดี → รวม
    { startDate: d("2026-11-05"), endDate: d("2026-11-08") }, // ซ้อน 4–6 พ.ย. → รวม
    { startDate: d("2026-10-22"), endDate: d("2026-10-24") }, // จบวันนี้ — ยังนับ
  ], "2026-10-24");
  assert.deepEqual(got, [
    { from: "2026-10-22", to: "2026-10-24" },
    { from: "2026-10-28", to: "2026-11-01" },
    { from: "2026-11-04", to: "2026-11-08" },
  ]);
});

test("overlapping / isBookedOn รวมขอบเขตทั้งสองด้าน (ตรงกับ rangesOverlap ฝั่ง server)", () => {
  const r = [{ from: "2026-11-04", to: "2026-11-06" }];
  assert.equal(overlapping(r, "2026-11-01", "2026-11-04").length, 1);
  assert.equal(overlapping(r, "2026-11-06", "2026-11-09").length, 1);
  assert.equal(overlapping(r, "2026-11-07", "2026-11-09").length, 0);
  assert.equal(overlapping(r, "2026-11-01", "2026-11-03").length, 0);
  assert.equal(isBookedOn(r, "2026-11-05"), true);
  assert.equal(isBookedOn(r, "2026-11-07"), false);
});

test("formatRangeTH: วันเดียว · เดือนเดียวกัน · ข้ามเดือน · ข้ามปี", () => {
  assert.equal(formatRangeTH({ from: "2026-11-18", to: "2026-11-18" }, 2026), "18 พ.ย.");
  assert.equal(formatRangeTH({ from: "2026-10-28", to: "2026-10-30" }, 2026), "28–30 ต.ค.");
  assert.equal(formatRangeTH({ from: "2026-10-30", to: "2026-11-02" }, 2026), "30 ต.ค.–2 พ.ย.");
  assert.equal(formatRangeTH({ from: "2027-01-03", to: "2027-01-05" }, 2026), "3–5 ม.ค. 2570");
  assert.equal(formatRangeTH({ from: "2026-12-30", to: "2027-01-02" }, 2026), "30 ธ.ค. 2569–2 ม.ค. 2570");
});

test("suggestFreeWindow: ช่วงว่างแรกที่ยาวเท่าเดิมหลังคิวที่ชน ข้ามคิวถัดไปของทุกเครื่อง", () => {
  const nb = [{ from: "2026-10-28", to: "2026-10-30" }, { from: "2026-11-04", to: "2026-11-06" }];
  const tb = [{ from: "2026-11-08", to: "2026-11-08" }];
  // ขอ 3–5 พ.ย. (3 วัน) ชน NB 4–6 → เริ่มหา 7 พ.ย. แต่ TB ติด 8 → เลื่อนไป 9–11
  assert.deepEqual(suggestFreeWindow([nb, tb], "2026-11-03", "2026-11-05"), { from: "2026-11-09", to: "2026-11-11" });
  assert.deepEqual(suggestFreeWindow([nb], "2026-11-03", "2026-11-05"), { from: "2026-11-07", to: "2026-11-09" });
  assert.equal(suggestFreeWindow([nb], "2026-11-01", "2026-11-03"), null); // ไม่ชน = ไม่ต้องเสนอ
  assert.equal(suggestFreeWindow([nb], "2026-11-05", "2026-11-03"), null); // ช่วงกลับหัว
});

test("addDaysISO ข้ามเดือนและไม่ขึ้นกับเขตเวลา", () => {
  assert.equal(addDaysISO("2026-10-31", 1), "2026-11-01");
  assert.equal(addDaysISO("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28");
});
