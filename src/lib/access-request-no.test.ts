import test from "node:test";
import assert from "node:assert/strict";
import { accessDailyPrefix, formatAccessRequestNo, nextAccessRequestSeq } from "./access-request-no";

test("prefix ต่างกันตามชนิดคำขอ", () => {
  const now = new Date(Date.UTC(2026, 7, 22, 5, 0)); // 12:00 ไทย
  assert.equal(accessDailyPrefix("grant", now), "AR-20260822-");
  assert.equal(accessDailyPrefix("revoke", now), "RV-20260822-");
});

test("ขอบเขตเวลา 23:30 ไทย ต้องได้วันที่ไทย ไม่ใช่วัน UTC ก่อนหน้า", () => {
  // 23:30 น. วันที่ 22 ส.ค. เวลาไทย = 16:30 UTC วันเดียวกัน (ไทย UTC+7) — ทดสอบใกล้เที่ยงคืนไทย
  const beforeMidnightTH = new Date(Date.UTC(2026, 7, 22, 16, 30)); // 23:30 ไทย 22 ส.ค.
  assert.equal(accessDailyPrefix("grant", beforeMidnightTH), "AR-20260822-");

  const afterMidnightTH = new Date(Date.UTC(2026, 7, 22, 17, 30)); // 00:30 ไทย 23 ส.ค. — ข้ามวันแล้ว
  assert.equal(accessDailyPrefix("grant", afterMidnightTH), "AR-20260823-");
});

test("ยื่นตอน 20:00 UTC (03:00 ไทยวันถัดไป) ต้องไม่ใช้วัน UTC เดิม — จุดที่ procurement-request/route.ts เคยพลาด", () => {
  const utcLateEvening = new Date(Date.UTC(2026, 7, 22, 20, 0)); // 03:00 ไทย 23 ส.ค.
  assert.equal(accessDailyPrefix("grant", utcLateEvening), "AR-20260823-");
});

test("formatAccessRequestNo: เติมเลขนำหน้าให้ครบ 4 หลัก", () => {
  assert.equal(formatAccessRequestNo("AR-20260822-", 5), "AR-20260822-0005");
  assert.equal(formatAccessRequestNo("AR-20260822-", 42), "AR-20260822-0042");
  assert.equal(formatAccessRequestNo("AR-20260822-", 12345), "AR-20260822-12345");
});

test("nextAccessRequestSeq: เริ่มที่ 1 เมื่อยังไม่มีใบวันนั้น", () => {
  assert.equal(nextAccessRequestSeq("AR-20260822-", null), 1);
});

test("nextAccessRequestSeq: บวกจากเลขล่าสุดของ prefix เดียวกัน", () => {
  assert.equal(nextAccessRequestSeq("AR-20260822-", "AR-20260822-0007"), 8);
});
