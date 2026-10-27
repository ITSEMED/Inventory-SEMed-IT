import { test } from "node:test";
import assert from "node:assert/strict";
import { cpuReleaseYear, estimatePurchaseYear, ageFromYear } from "./age-estimate.pure";

/** ชื่อ CPU ทุกแบบที่มีในทะเบียนจริง (2569-10-27) → ปีที่รุ่นนั้นออกขาย · null = แปลงไม่ได้/ไม่ใช่ CPU */
const FIXTURE: [string, number | null][] = [
  ["11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz", 2021],
  ["11th Gen Intel(R) Core(TM) i5-1155G7 @ 2.50GHz", 2021],
  ["12th Gen Intel(R) Core(TM) i5-12400", 2022],
  ["13th Gen Intel(R) Core(TM) i5-13420H", 2023],
  ["AMD A10-9700", 2016],
  ["AMD A9-9425", 2016],
  ["AMD A9120 RADEON", null],
  ["AMD ATHLON SILVER 3050U", 2020],
  ["AMD Ryzen 3 2200G 3.50GH", 2018],
  ["AMD Ryzen 3 2200G 3.50GHz", 2018],
  ["AMD Ryzen 3 3200G 3.50GHz", 2019],
  ["AMD Ryzen 3 3200U", 2019],
  ["AMD Ryzen 3 3250U", 2019],
  ["AMD Ryzen 3 3250U with Radeon Graphics", 2019],
  ["AMD Ryzen 5 5500U 4.00GHz", 2021],
  ["AMD Ryzen 5 5500U @ 4.00GHz", 2021],
  ["AMD Ryzen 7 2700X", 2018],
  ["AMD Ryzen 7 8845HS (3.80GHz)", 2024],
  ["AMD Ryzen 9 9950x @5.7 GHZ", 2024],
  ["Home", null],
  ["Intel Celeron G4930 @ 3.20GHz", 2019],
  ["Intel Celeron G540 @ 2.50GHz", 2011],
  ["Intel Core I3 14100", 2024],
  ["Intel Core I5 13420H @2.1GHz", 2023],
  ["Intel Core Ultra 5 225", 2024],
  ["Intel Core i3 1315U", 2023],
  ["Intel Core i3 14100 @ 3.50GHz", 2024],
  ["Intel Core i3 3227U @ 1.90GHz", 2012],
  ["Intel Core i3 4030U @ 1.90GHz", 2013],
  ["Intel Core i3 6100 @ 3.70GHz", 2015],
  ["Intel Core i3 7020U @ 2.50GHz", 2017],
  ["Intel Core i3 7100U @ 2.40GHz", 2017],
  ["Intel Core i3 8100 @ 3.20GHz", 2018],
  ["Intel Core i3 8100 @ 3.60GHz", 2018],
  ["Intel Core i3 9100 @ 3.60GHz", 2019],
  ["Intel Core i3 i3-1115G4 @ 3.00GHz", 2021],
  ["Intel Core i3-10100 @ 3.60GHz", 2020],
  ["Intel Core i3-4005U", 2013],
  ["Intel Core i3-6100 @3.6 GHz", 2015],
  ["Intel Core i3-8100 @ 3.60GHz", 2018],
  ["Intel Core i3-8109U @ 3.00GHz", 2018],
  ["Intel Core i3-8145U @ 2.10GHz", 2018],
  ["Intel Core i5 10500T @ 2.30 GHz", 2020],
  ["Intel Core i5 10505 @ 3.2 GHz", 2020],
  ["Intel Core i5 12500 @ 3.00GHz", 2022],
  ["Intel Core i5 12500 @3.00GHz", 2022],
  ["Intel Core i5 13420H", 2023],
  ["Intel Core i5 14400 @ 2.50GHz", 2024],
  ["Intel Core i5 4310U @ 2.00GHz", 2013],
  ["Intel Core i5 7200U @ 2.50GHz", 2017],
  ["Intel Core i5 7500 @ 3.40 GHz", 2017],
  ["Intel Core i5 7500T", 2017],
  ["Intel Core i5-11400 @ 2.6 GHz", 2021],
  ["Intel Core i5-12500 @ 3.0GHz", 2022],
  ["Intel Core i5-7300U @ 2.60 Ghz", 2017],
  ["Intel Core i5-9400 @ 2.90GHz", 2019],
  ["Intel Core i7 14700F", 2024],
  ["Intel Core i7 9700 @ 3.00GHz", 2019],
  ["Intel Pentium 2020M @ 2.40GHz", 2012],
  ["Intel Pentium G3240 @ 3.10GHz", 2014],
  ["Intel Pentium G4400 @ 3.30GHz", 2015],
  ["Intel Pentium G4400T @ 2.90GHz", 2015],
  ["Intel Pentium G620 @ 2.60GHz", 2011],
  ["Intel Pentium J3710 @ 1.60GHz", 2016],
  ["Intel Pentium T4300 @ 2.10GHz", 2009],
  ["Intel Xeon", null],
  ["Intel Xeon E3-1125 v5 @3.30GHz", 2015],
  ["Intel Xeon E3-1225 v5 @3.30GHz", 2015],
  ["Intel Xeon Silver 4314 @ 2.40GHz", 2021],
  ["Intel(R) Core(TM) i3-8145U CPU @ 2.10GHz", 2018],
  ["Intel(R) Core(TM) i5-10505 CPU @ 3.20GHz", 2020],
  ["Intel(R) Core(TM) i5-14400", 2024],
  ["Intel(R) Core(TM) i5-14500", 2024],
  ["Intel(R) Core(TM) i5-9600 CPU @ 3.10GHz", 2019],
  ["amd ryzen 3 2200G @ 3.50Ghz", 2018],
  ["intel Core 2 Duo E8200 @ 2.66Ghz", 2008],
  ["intel core i5 13420H", 2023],
  ["", null],
];

for (const [text, year] of FIXTURE) {
  test(`cpuReleaseYear: ${JSON.stringify(text)} → ${year}`, () => {
    assert.equal(cpuReleaseYear(text), year);
  });
}

test("cpuReleaseYear: null/undefined → null", () => {
  assert.equal(cpuReleaseYear(null), null);
  assert.equal(cpuReleaseYear(undefined), null);
});

const base = { purchaseYear: null, biosYear: null, cpuText: null, warrantyEndISO: null, warrantyYears: 1, dateAddedISO: null };

test("estimatePurchaseYear: ปีที่กรอกเองชนะทุกแหล่ง", () => {
  assert.deepEqual(
    estimatePurchaseYear({ ...base, purchaseYear: 2020, biosYear: 2023, cpuText: "Intel Core i5 13420H", warrantyEndISO: "2024-01-01", dateAddedISO: "2025-01-01" }),
    { year: 2020, source: "manual" },
  );
});

test("estimatePurchaseYear: มี BIOS กับ CPU ใกล้กัน → ใช้ BIOS", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, biosYear: 2019, cpuText: "Intel Core i3 8100" }), { year: 2019, source: "bios" });
});

test("estimatePurchaseYear: BIOS ใหม่กว่า CPU เกิน 3 ปี (อัปเดต BIOS) → ใช้ CPU + 1", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, biosYear: 2025, cpuText: "Intel Core i3 8100" }), { year: 2019, source: "cpu" });
});

test("estimatePurchaseYear: CPU อย่างเดียว → ปีรุ่นออก + 1", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, cpuText: "AMD Ryzen 5 5500U" }), { year: 2022, source: "cpu" });
});

test("estimatePurchaseYear: BIOS อย่างเดียว", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, biosYear: 2020, cpuText: "Home" }), { year: 2020, source: "bios" });
});

test("estimatePurchaseYear: ไม่มี CPU/BIOS → วันหมดประกัน − ระยะประกัน", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, warrantyEndISO: "2023-11-30", warrantyYears: 1, dateAddedISO: "2025-03-01" }), { year: 2022, source: "warranty" });
});

test("estimatePurchaseYear: เหลือแค่วันรับเข้า", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, dateAddedISO: "2025-03-01" }), { year: 2025, source: "added" });
});

test("estimatePurchaseYear: ไม่มีอะไรเลย → null", () => {
  assert.deepEqual(estimatePurchaseYear(base), { year: null, source: null });
});

test("ageFromYear: ซื้อ 2021 ณ 27 ต.ค. 2026 ≈ 5.25 ปี (นับจากกลางปีที่ซื้อ)", () => {
  const a = ageFromYear(2021, "2026-10-27")!;
  assert.ok(Math.abs(a - 5.25) < 0.01, `got ${a}`);
});

test("ageFromYear: ปีในอนาคต → 0 · null → null", () => {
  assert.equal(ageFromYear(2027, "2026-10-27"), 0);
  assert.equal(ageFromYear(null, "2026-10-27"), null);
});

test("estimatePurchaseYear: BIOS เก่ากว่า CPU (VM/BIOS ค่าโรงงาน) → ไม่เชื่อ BIOS ใช้ CPU + 1", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, biosYear: 2012, cpuText: "Intel Xeon Silver 4314 @ 2.40GHz" }), { year: 2022, source: "cpu" });
});

test("estimatePurchaseYear: BIOS ก่อนปี CPU 1 ปี ยังเชื่อได้ (BIOS ออกก่อนรุ่นวางขาย)", () => {
  assert.deepEqual(estimatePurchaseYear({ ...base, biosYear: 2017, cpuText: "Intel Core i3 8100" }), { year: 2017, source: "bios" });
});
