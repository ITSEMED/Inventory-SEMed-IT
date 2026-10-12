import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_PRESETS, backupUsageAt, calcBackup, DEFAULT_BACKUP_INPUT, recommendDrives, type BackupInput } from "./backup";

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

test("calcBackup บอกช่องที่กรอกผิด", () => {
  const bad = (patch: Partial<typeof DEFAULT_BACKUP_INPUT>) => {
    const r = calcBackup({ ...DEFAULT_BACKUP_INPUT, ...patch });
    return r.ok ? null : r.field;
  };
  assert.equal(bad({ sourceTb: 0 }), "sourceTb");
  assert.equal(bad({ dedupeRatio: 0.5 }), "dedupeRatio");
  assert.equal(bad({ compressionPct: 100 }), "compressionPct");
});

test("backupUsageAt: วันแรกมี full ชุดเดียว แล้วสำเนาค่อย ๆ สะสมตามเวลา", () => {
  const d0 = backupUsageAt(DEFAULT_BACKUP_INPUT, 0)!;
  assert.equal(d0.fullCount, 1);
  assert.equal(d0.incrementalCount, 0);
  // เดือนที่ 3: full ปัจจุบัน 1 + รายสัปดาห์ครบ 4 + รายเดือน 3 = 8 ชุด และ incremental ครบ 14 วัน
  const m3 = backupUsageAt(DEFAULT_BACKUP_INPUT, 3)!;
  assert.equal(m3.fullCount, 8);
  assert.equal(m3.incrementalCount, 14);
  assert.ok(m3.totalTb > d0.totalTb);
});

test("backupUsageAt: ปลายแผนเมื่อสำเนาครบแล้ว เท่ากับ requiredTb ของ calcBackup", () => {
  const r = calcBackup(DEFAULT_BACKUP_INPUT);
  assert.equal(r.ok, true);
  const end = backupUsageAt(DEFAULT_BACKUP_INPUT, 12)!;
  if (r.ok) {
    assert.equal(end.fullCount, r.fullCount);
    assert.ok(Math.abs(end.totalTb - r.requiredTb) < 1e-9);
  }
});

test("backupUsageAt: Forever-incremental มี full ชุดเดียวตลอด และค่าที่กรอกใช้ไม่ได้คืน null", () => {
  assert.equal(backupUsageAt({ ...DEFAULT_BACKUP_INPUT, strategy: "forever" }, 24)!.fullCount, 1);
  assert.equal(backupUsageAt({ ...DEFAULT_BACKUP_INPUT, sourceTb: 0 }, 6), null);
});

test("นโยบายสำเร็จรูป: ชุด GFS มาตรฐานตรงกับค่าเริ่มต้นของหน้า", () => {
  const p = BACKUP_PRESETS.find((x) => x.key === "gfs")!;
  assert.deepEqual([p.strategy, p.dailyKeep, p.weeklyFulls, p.monthlyFulls, p.yearlyFulls], [DEFAULT_BACKUP_INPUT.strategy, DEFAULT_BACKUP_INPUT.dailyKeep, DEFAULT_BACKUP_INPUT.weeklyFulls, DEFAULT_BACKUP_INPUT.monthlyFulls, DEFAULT_BACKUP_INPUT.yearlyFulls]);
});
