/**
 * คำนวณขนาดที่เก็บ backup (repository) — pure ไม่มี import ใด ๆ
 * หน่วยเป็น TB ตามฉลาก (10^12) ทั้งหมด · ผลเป็นค่าประมาณ ไม่ใช่ตัวเลขจากซอฟต์แวร์ backup ตัวใดตัวหนึ่ง
 */

export type BackupStrategy = "gfs" | "forever";

export type BackupInput = {
  /** ขนาดข้อมูลต้นทาง (TB) */
  sourceTb: number;
  /** ส่วนที่เปลี่ยนต่อวัน (%) */
  dailyChangePct: number;
  /** ข้อมูลโตต่อปี (%) */
  annualGrowthPct: number;
  /** วางแผนล่วงหน้ากี่ปี (ขนาดต้นทางโตตามอัตราข้างบน) */
  planYears: number;
  strategy: BackupStrategy;
  /** เก็บ incremental รายวันกี่วัน */
  dailyKeep: number;
  /** เก็บ full รายสัปดาห์/เดือน/ปี กี่ชุด (ใช้เฉพาะ GFS) */
  weeklyFulls: number;
  monthlyFulls: number;
  yearlyFulls: number;
  /** ประหยัดจากการบีบอัด (%) */
  compressionPct: number;
  /** อัตรา dedupe (เท่า) เช่น 1.5 */
  dedupeRatio: number;
  /** พื้นที่ทำงาน/เผื่อ merge (% ของยอดรวม) */
  workspacePct: number;
};

export const DEFAULT_BACKUP_INPUT: BackupInput = {
  sourceTb: 10,
  dailyChangePct: 2,
  annualGrowthPct: 15,
  planYears: 1,
  strategy: "gfs",
  dailyKeep: 14,
  weeklyFulls: 4,
  monthlyFulls: 12,
  yearlyFulls: 1,
  compressionPct: 30,
  dedupeRatio: 1.5,
  workspacePct: 20,
};

export type BackupResult =
  | {
      ok: true;
      /** ขนาดข้อมูลต้นทางหลังโตตามที่วางแผน */
      projectedSourceTb: number;
      /** ขนาด full 1 ชุดหลังบีบอัด/dedupe */
      fullTb: number;
      /** ขนาด incremental 1 วันหลังบีบอัด/dedupe */
      incrementalTb: number;
      fullCount: number;
      incrementalCount: number;
      fullsTb: number;
      incrementalsTb: number;
      workspaceTb: number;
      /** พื้นที่ที่ repository ต้องมี (ใช้ได้จริง) */
      requiredTb: number;
    }
  | { ok: false; error: string; /** ช่องที่กรอกผิด — หน้าแสดงข้อความใต้ช่องนี้ */ field: "sourceTb" | "dedupeRatio" | "compressionPct" };

const nonNeg = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0);

export function calcBackup(i: BackupInput): BackupResult {
  if (!(i.sourceTb > 0)) return { ok: false, field: "sourceTb", error: "ใส่ขนาดข้อมูลต้นทางมากกว่า 0 TB" };
  if (i.dedupeRatio < 1) return { ok: false, field: "dedupeRatio", error: "อัตรา dedupe ต้องไม่ต่ำกว่า 1 เท่า" };
  if (i.compressionPct < 0 || i.compressionPct >= 100) return { ok: false, field: "compressionPct", error: "ประหยัดจากการบีบอัดต้องอยู่ระหว่าง 0–99%" };

  const projected = i.sourceTb * (1 + nonNeg(i.annualGrowthPct) / 100) ** nonNeg(i.planYears);
  const reduce = (1 - i.compressionPct / 100) / i.dedupeRatio;
  const fullTb = projected * reduce;
  const incrementalTb = projected * (nonNeg(i.dailyChangePct) / 100) * reduce;

  // full ที่ใช้งานอยู่ 1 ชุดเสมอ + ชุดที่เก็บย้อนหลัง (เฉพาะ GFS)
  const fullCount = 1 + (i.strategy === "gfs" ? nonNeg(i.weeklyFulls) + nonNeg(i.monthlyFulls) + nonNeg(i.yearlyFulls) : 0);
  const incrementalCount = nonNeg(i.dailyKeep);

  const fullsTb = fullCount * fullTb;
  const incrementalsTb = incrementalCount * incrementalTb;
  const base = fullsTb + incrementalsTb;
  const workspaceTb = base * (nonNeg(i.workspacePct) / 100);
  return { ok: true, projectedSourceTb: projected, fullTb, incrementalTb, fullCount, incrementalCount, fullsTb, incrementalsTb, workspaceTb, requiredTb: base + workspaceTb };
}

/** จำนวนวันเฉลี่ยต่อเดือน ใช้แปลงเดือนของเส้นเวลาเป็นวัน */
const DAYS_PER_MONTH = 30.44;

export type BackupUsage = { fullCount: number; incrementalCount: number; fullsTb: number; incrementalsTb: number; workspaceTb: number; totalTb: number };

/**
 * พื้นที่ที่ที่เก็บ backup ใช้จริง ณ เดือนที่ `month` นับจากวันเริ่ม (0 = วันแรก) — ใช้วาดเส้นเวลาการเติมที่เก็บ
 * ต่างจาก calcBackup() ที่คิดกรณีปลายแผนและสำเนาครบตามนโยบาย: ตัวนี้นับเฉพาะสำเนาที่ "มีแล้ว" ในเดือนนั้น
 * (full รายสัปดาห์/เดือน/ปี ค่อย ๆ สะสมจนครบจำนวนที่เก็บ) คูณขนาดข้อมูลของเดือนนั้น (โตตามอัตราต่อปี)
 * เมื่อสำเนาครบแล้วและ month = ปลายแผน ผลรวมเท่ากับ requiredTb ของ calcBackup() · คืน null เมื่อค่าที่กรอกใช้ไม่ได้
 */
export function backupUsageAt(i: BackupInput, month: number): BackupUsage | null {
  if (!calcBackup(i).ok) return null;
  const m = nonNeg(month);
  const days = m * DAYS_PER_MONTH;
  const source = i.sourceTb * (1 + nonNeg(i.annualGrowthPct) / 100) ** (m / 12);
  const reduce = (1 - i.compressionPct / 100) / i.dedupeRatio;
  const kept = (limit: number, elapsed: number) => Math.min(nonNeg(limit), Math.floor(elapsed));
  const fullCount = 1 + (i.strategy === "gfs" ? kept(i.weeklyFulls, days / 7) + kept(i.monthlyFulls, m) + kept(i.yearlyFulls, m / 12) : 0);
  const incrementalCount = kept(i.dailyKeep, days);
  const fullsTb = fullCount * source * reduce;
  const incrementalsTb = incrementalCount * source * (nonNeg(i.dailyChangePct) / 100) * reduce;
  const workspaceTb = (fullsTb + incrementalsTb) * (nonNeg(i.workspacePct) / 100);
  return { fullCount, incrementalCount, fullsTb, incrementalsTb, workspaceTb, totalTb: fullsTb + incrementalsTb + workspaceTb };
}

/** นโยบายเก็บย้อนหลังสำเร็จรูป — กดแล้วตั้งวิธี backup และจำนวนที่เก็บให้ (ช่องอื่นไม่แตะ) */
export const BACKUP_PRESETS: { key: string; label: string; strategy: BackupStrategy; dailyKeep: number; weeklyFulls?: number; monthlyFulls?: number; yearlyFulls?: number }[] = [
  { key: "short", label: "สั้น 14 วัน", strategy: "forever", dailyKeep: 14 },
  { key: "gfs", label: "GFS มาตรฐาน 4-12-1", strategy: "gfs", dailyKeep: 14, weeklyFulls: 4, monthlyFulls: 12, yearlyFulls: 1 },
  { key: "long", label: "เก็บนาน 7 ปี", strategy: "gfs", dailyKeep: 30, weeklyFulls: 4, monthlyFulls: 12, yearlyFulls: 7 },
];

export const DRIVE_SIZES_TB = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24] as const;
export const BAY_OPTIONS = [2, 4, 5, 6, 8, 12, 16, 24] as const;

export type DriveRecommendation = { bays: number; driveTb: number | null; usableTb: number | null };

/**
 * ขนาดดิสก์เล็กสุดที่ทำให้ใช้ได้จริง ≥ requiredTb ในแต่ละจำนวนช่อง
 * parity = จำนวนดิสก์ที่เสียให้การป้องกัน (1 = RAID 5/SHR, 2 = RAID 6/SHR-2)
 * fsPct = overhead ของ filesystem เป็นเศษส่วน (0-1)
 */
export function recommendDrives(requiredTb: number, parity: 1 | 2, fsPct: number): DriveRecommendation[] {
  return BAY_OPTIONS.map((bays) => {
    const dataDisks = bays - parity;
    if (dataDisks < 1) return { bays, driveTb: null, usableTb: null };
    for (const driveTb of DRIVE_SIZES_TB) {
      const usable = dataDisks * driveTb * (1 - fsPct);
      if (usable >= requiredTb) return { bays, driveTb, usableTb: usable };
    }
    return { bays, driveTb: null, usableTb: null };
  });
}
