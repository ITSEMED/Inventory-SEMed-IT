import { test } from "node:test";
import assert from "node:assert/strict";
import { calcBackup, DEFAULT_BACKUP_INPUT, recommendDrives, type BackupInput } from "./backup";

const base: BackupInput = {
  ...DEFAULT_BACKUP_INPUT,
  sourceTb: 10,
  annualGrowthPct: 0,
  planYears: 1,
  compressionPct: 0,
  dedupeRatio: 1,
  dailyChangePct: 10,
  dailyKeep: 5,
  workspacePct: 0,
};

function ok(i: BackupInput) {
  const r = calcBackup(i);
  assert.equal(r.ok, true);
  return r as Extract<ReturnType<typeof calcBackup>, { ok: true }>;
}

test("GFS: full 1 ชุดที่ใช้งาน + weekly/monthly/yearly + incremental รายวัน", () => {
  const r = ok({ ...base, strategy: "gfs", weeklyFulls: 4, monthlyFulls: 12, yearlyFulls: 1 });
  assert.equal(r.fullCount, 18);
  assert.equal(r.fullsTb, 180); // 18 × 10
  assert.equal(r.incrementalTb, 1); // 10% ของ 10TB
  assert.equal(r.incrementalsTb, 5);
  assert.equal(r.requiredTb, 185);
});

test("forever-incremental: full เพียง 1 ชุด ไม่นับ weekly/monthly/yearly", () => {
  const r = ok({ ...base, strategy: "forever", weeklyFulls: 4, monthlyFulls: 12, yearlyFulls: 1 });
  assert.equal(r.fullCount, 1);
  assert.equal(r.requiredTb, 15);
});

test("บีบอัด 50% + dedupe 2 เท่า → เหลือ 1 ส่วน 4 ของเดิม", () => {
  const r = ok({ ...base, strategy: "forever", compressionPct: 50, dedupeRatio: 2 });
  assert.equal(r.fullTb, 2.5);
  assert.equal(r.requiredTb, 3.75);
});

test("ข้อมูลโตปีละ 20% วางแผน 2 ปี → ต้นทาง 14.4 TB", () => {
  const r = ok({ ...base, strategy: "forever", annualGrowthPct: 20, planYears: 2, dailyKeep: 0 });
  assert.ok(Math.abs(r.projectedSourceTb - 14.4) < 1e-9);
});

test("พื้นที่ทำงานบวกเพิ่มจากยอดรวม", () => {
  const r = ok({ ...base, strategy: "forever", workspacePct: 20 });
  assert.equal(r.workspaceTb, 3);
  assert.equal(r.requiredTb, 18);
});

test("ค่าที่ไม่สมเหตุสมผลคืนข้อผิดพลาด ไม่ใช่ NaN", () => {
  assert.equal(calcBackup({ ...base, sourceTb: 0 }).ok, false);
  assert.equal(calcBackup({ ...base, dedupeRatio: 0.5 }).ok, false);
  assert.equal(calcBackup({ ...base, compressionPct: 100 }).ok, false);
});

test("recommendDrives: เลือกดิสก์เล็กสุดที่พอ และ null เมื่อช่องน้อยเกินไป", () => {
  const rec = recommendDrives(20, 2, 0.04);
  const eight = rec.find((r) => r.bays === 8)!;
  // 6 ลูกข้อมูล × 4TB × 0.96 = 23.04 ≥ 20
  assert.equal(eight.driveTb, 4);
  const two = rec.find((r) => r.bays === 2)!;
  assert.equal(two.driveTb, null); // RAID 6 ต้องมีข้อมูลอย่างน้อย 1 ลูก — 2 ช่องไม่พอ
});

test("recommendDrives: ต้องการมากเกินกว่าดิสก์ใหญ่สุดจะรับไหว → null", () => {
  const rec = recommendDrives(1000, 1, 0);
  assert.equal(rec.find((r) => r.bays === 24)!.driveTb, null);
});
