import { test } from "node:test";
import assert from "node:assert/strict";
import { deptTurnover, turnoverRangeForPreset, type TurnoverPerson } from "./employee-turnover";

/** ขอบเขตช่วง/วันที่ที่ deptTurnover เทียบ — ยึด UTC midnight เหมือน toDateOnly() ข้างใน */
const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
/** "วันนี้" ที่ส่งให้ turnoverRangeForPreset — ต้องเป็น Date แบบ local เพราะฟังก์ชันอ่านด้วย
 *  getFullYear/getMonth/getDate (local getter) ถ้าสร้างด้วย Date.UTC เทสต์จะ fail ในไทม์โซนฝั่งลบ */
const localAt = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const range = { from: at(2026, 1, 1), to: at(2026, 6, 30) };

test("นับเข้า-ออกเฉพาะที่อยู่ในช่วง", () => {
  const people: TurnoverPerson[] = [
    { isActive: true, hireDate: "2026-02-15", resignDate: null },   // เข้าในช่วง
    { isActive: true, hireDate: "2025-01-01", resignDate: null },   // เข้าก่อนช่วง — ไม่นับเข้า
    { isActive: false, hireDate: "2020-01-01", resignDate: "2026-03-01" }, // ออกในช่วง
    { isActive: false, hireDate: "2020-01-01", resignDate: "2025-12-01" }, // ออกก่อนช่วง — ไม่นับออก
  ];
  const r = deptTurnover(people, range);
  assert.equal(r.joined, 1);
  assert.equal(r.left, 1);
  assert.equal(r.net, 0);
});

test("คนที่ hireDate เป็น null ไม่นับเป็นเข้าใหม่ แต่นับเป็นฐานหัวคน", () => {
  const people: TurnoverPerson[] = [{ isActive: true, hireDate: null, resignDate: null }];
  const r = deptTurnover(people, range);
  assert.equal(r.joined, 0);
  assert.equal(r.headcountAtStart, 1);
  assert.equal(r.unknownHireDate, 1);
});

test("headcountAtStart เป็น 0 ต้องไม่หารศูนย์ — % ต้องเป็น 0 ไม่ใช่ NaN/Infinity", () => {
  const people: TurnoverPerson[] = [{ isActive: true, hireDate: "2026-03-01", resignDate: null }];
  const r = deptTurnover(people, range);
  assert.equal(r.headcountAtStart, 0);
  assert.equal(r.joinedPct, 0);
  assert.equal(r.leftPct, 0);
});

test("เข้าและออกภายในช่วงเดียวกัน — นับทั้งเข้าและออก แต่ไม่นับในฐานหัวคนก่อนช่วง", () => {
  const people: TurnoverPerson[] = [{ isActive: false, hireDate: "2026-02-01", resignDate: "2026-04-01" }];
  const r = deptTurnover(people, range);
  assert.equal(r.joined, 1);
  assert.equal(r.left, 1);
  assert.equal(r.headcountAtStart, 0);
});

test("ขอบเขตช่วงแบบ inclusive ทั้งสองปลาย", () => {
  const people: TurnoverPerson[] = [
    { isActive: true, hireDate: "2026-01-01", resignDate: null },  // ตรงขอบล่าง
    { isActive: false, hireDate: "2020-01-01", resignDate: "2026-06-30" }, // ตรงขอบบน
  ];
  const r = deptTurnover(people, range);
  assert.equal(r.joined, 1);
  assert.equal(r.left, 1);
});

test("พ้นสภาพแล้วแต่ไม่รู้วันไหน — ไม่นับเข้าฐานหัวคน (ไม่งั้นตัวหารพองจนอัตราออกต่ำกว่าจริง)", () => {
  const people: TurnoverPerson[] = [
    { isActive: false, hireDate: null, resignDate: null },          // คนเก่าที่ออกไปก่อนระบบเก็บวันที่
    { isActive: true, hireDate: "2020-01-01", resignDate: null },   // ยังทำงานอยู่ — เข้าฐาน
    { isActive: false, hireDate: "2020-01-01", resignDate: "2026-03-01" }, // ออกในช่วง — เข้าฐาน
  ];
  const r = deptTurnover(people, range);
  assert.equal(r.headcountAtStart, 2);
  assert.equal(r.unknownResignDate, 1);
  assert.equal(r.left, 1);
  assert.equal(r.leftPct, 50); // 1 จาก 2 ไม่ใช่ 1 จาก 3
});

test("headcountNow นับจาก isActive ปัจจุบัน ไม่ขึ้นกับช่วงเวลา", () => {
  const people: TurnoverPerson[] = [
    { isActive: true, hireDate: null, resignDate: null },
    { isActive: false, hireDate: null, resignDate: "2020-01-01" },
  ];
  const r = deptTurnover(people, range);
  assert.equal(r.headcountNow, 1);
});

test("turnoverRangeForPreset: 3m ย้อนหลัง 3 เดือนเต็มจากวันนี้", () => {
  const now = localAt(2026, 6, 15);
  const r = turnoverRangeForPreset("3m", now);
  assert.deepEqual(r.from, at(2026, 3, 15));
  assert.deepEqual(r.to, at(2026, 6, 15));
});

test("turnoverRangeForPreset: ลบเดือนแล้ววันล้น ต้องหนีบเป็นวันสุดท้ายของเดือนปลายทาง", () => {
  // 31 พ.ค. ย้อน 3 เดือน = ก.พ. ซึ่งไม่มีวันที่ 31 — ถ้าไม่หนีบ Date.UTC จะทดไปเป็น 3 มี.ค.
  // ทำให้ช่วงสั้นกว่าที่ระบุ คนที่เข้า/ออกวันที่ 1-2 มี.ค. หลุดออกจากการนับเงียบ ๆ
  const r = turnoverRangeForPreset("3m", localAt(2026, 5, 31));
  assert.deepEqual(r.from, at(2026, 2, 28));
});

test("turnoverRangeForPreset: fiscal ก่อน ต.ค. อยู่ปีงบที่ขึ้นต้นตุลาคมปีก่อนหน้า", () => {
  const now = localAt(2026, 6, 15); // มิถุนายน — ยังไม่ขึ้นปีงบใหม่
  const r = turnoverRangeForPreset("fiscal", now);
  assert.deepEqual(r.from, at(2025, 10, 1));
});

test("turnoverRangeForPreset: fiscal ตั้งแต่ ต.ค. เป็นต้นไปอยู่ปีงบที่ขึ้นต้นตุลาคมปีเดียวกัน", () => {
  const now = localAt(2026, 11, 5); // พฤศจิกายน — เข้าปีงบใหม่แล้ว
  const r = turnoverRangeForPreset("fiscal", now);
  assert.deepEqual(r.from, at(2026, 10, 1));
});
