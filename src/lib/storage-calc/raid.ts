/**
 * คำนวณความจุ RAID — pure ไม่มี import ใด ๆ (ใช้ทั้งฝั่ง client และเทสต์)
 *
 * หน่วย: ตัวเลขทุกตัวเป็น "TB ตามฉลากดิสก์" (ทศนิยม 10^12) — ผู้เรียกแปลงเป็น TiB เองด้วย tbToTib()
 * ผลทั้งหมดเป็น **ค่าประมาณ** (overhead ของ filesystem/ระบบจริงต่างกันตามรุ่นและเวอร์ชัน)
 */

export type RaidLevel = "jbod" | "raid0" | "raid1" | "raid5" | "raid6" | "raid10" | "shr1" | "shr2";

export const RAID_LEVELS: { key: RaidLevel; label: string; minDisks: number; hint: string }[] = [
  { key: "jbod", label: "JBOD / Basic", minDisks: 1, hint: "ต่อกันเฉย ๆ ไม่มีการป้องกัน ดิสก์ลูกไหนพัง ข้อมูลในลูกนั้นหาย" },
  { key: "raid0", label: "RAID 0", minDisks: 2, hint: "เร็วสุด ไม่มีการป้องกันเลย ลูกเดียวพังข้อมูลหายทั้งชุด" },
  { key: "raid1", label: "RAID 1", minDisks: 2, hint: "สำเนาทุกลูก ใช้ได้เท่าดิสก์ลูกเดียว ทนพังได้จนเหลือลูกเดียว" },
  { key: "raid5", label: "RAID 5", minDisks: 3, hint: "ทนดิสก์พังได้ 1 ลูก" },
  { key: "raid6", label: "RAID 6", minDisks: 4, hint: "ทนดิสก์พังได้ 2 ลูก — แนะนำสำหรับที่เก็บ backup" },
  { key: "raid10", label: "RAID 10", minDisks: 4, hint: "ต้องเป็นจำนวนคู่ ทนได้ 1 ลูกแน่นอน (สูงสุดครึ่งหนึ่งถ้าพังคนละคู่)" },
  { key: "shr1", label: "SHR (ทน 1 ลูก)", minDisks: 2, hint: "Synology Hybrid RAID ใช้ดิสก์ต่างขนาดได้ — บางรุ่นอาจไม่มีให้เลือก" },
  { key: "shr2", label: "SHR-2 (ทน 2 ลูก)", minDisks: 4, hint: "Synology Hybrid RAID ทน 2 ลูก — บางรุ่นอาจไม่มีให้เลือก" },
];

export type RaidResult =
  | {
      ok: true;
      /** รวมความจุดิบของดิสก์ทุกลูก */
      raw: number;
      /** พื้นที่ใช้เก็บข้อมูลได้จริง (ก่อนหัก filesystem) */
      usable: number;
      /** พื้นที่ที่ใช้เป็นตัวป้องกัน (parity/สำเนา) */
      protection: number;
      /** พื้นที่ที่ใช้ไม่ได้เพราะดิสก์ใหญ่กว่าลูกอื่น */
      wasted: number;
      /** ทนดิสก์พังได้กี่ลูก: รับประกัน / สูงสุด */
      tolerance: { guaranteed: number; max: number };
    }
  | { ok: false; error: string };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function calcRaid(level: RaidLevel, sizes: number[]): RaidResult {
  const disks = sizes.filter((s) => Number.isFinite(s) && s > 0);
  const n = disks.length;
  const meta = RAID_LEVELS.find((l) => l.key === level)!;
  if (n < meta.minDisks) return { ok: false, error: `${meta.label} ต้องใช้ดิสก์อย่างน้อย ${meta.minDisks} ลูก (ตอนนี้มี ${n})` };

  const raw = sum(disks);
  const min = Math.min(...disks);
  const sorted = [...disks].sort((a, b) => b - a);

  if (level === "jbod") return { ok: true, raw, usable: raw, protection: 0, wasted: 0, tolerance: { guaranteed: 0, max: 0 } };

  if (level === "shr1" || level === "shr2") {
    const k = level === "shr1" ? 1 : 2;
    const top = sum(sorted.slice(0, k));
    const usable = raw - top;
    // SHR แบ่งดิสก์เป็นชั้นตามขนาด ชั้นที่มีดิสก์มากกว่า k ลูกเท่านั้นที่ป้องกันได้ (เสีย k ส่วนของชั้นนั้น)
    // ชั้นพวกนั้นสูงรวมกันเท่าดิสก์ลูกใหญ่อันดับ k+1 → ตัวป้องกัน = k × ลูกนั้น ส่วนที่เหลือของลูกใหญ่สุดใช้ไม่ได้
    const protection = k * (sorted[k] ?? 0);
    return { ok: true, raw, usable, protection, wasted: top - protection, tolerance: { guaranteed: k, max: k } };
  }

  // RAID แบบดั้งเดิม: ทุกลูกถูกตัดเหลือเท่าลูกเล็กสุด
  const wasted = raw - n * min;
  if (level === "raid0") return { ok: true, raw, usable: n * min, protection: 0, wasted, tolerance: { guaranteed: 0, max: 0 } };
  if (level === "raid1") return { ok: true, raw, usable: min, protection: (n - 1) * min, wasted, tolerance: { guaranteed: n - 1, max: n - 1 } };
  if (level === "raid5") return { ok: true, raw, usable: (n - 1) * min, protection: min, wasted, tolerance: { guaranteed: 1, max: 1 } };
  if (level === "raid6") return { ok: true, raw, usable: (n - 2) * min, protection: 2 * min, wasted, tolerance: { guaranteed: 2, max: 2 } };
  // raid10
  if (n % 2 !== 0) return { ok: false, error: `RAID 10 ต้องใช้ดิสก์จำนวนคู่ (ตอนนี้มี ${n} ลูก)` };
  return { ok: true, raw, usable: (n / 2) * min, protection: (n / 2) * min, wasted, tolerance: { guaranteed: 1, max: n / 2 } };
}

/**
 * ข้อมูลยังอยู่ไหมถ้าดิสก์ลำดับที่ `failed` (index ใน sizes) พัง
 * RAID 10: ถือว่าดิสก์จับคู่ตามลำดับที่ใส่ (0-1, 2-3, …) — ข้อมูลหายเมื่อพังทั้งคู่
 */
export function survives(level: RaidLevel, diskCount: number, failed: number[]): boolean {
  const f = new Set(failed.filter((i) => i >= 0 && i < diskCount));
  const count = f.size;
  switch (level) {
    case "jbod":
    case "raid0":
      return count === 0;
    case "raid1":
      return count < diskCount;
    case "raid5":
    case "shr1":
      return count <= 1;
    case "raid6":
    case "shr2":
      return count <= 2;
    case "raid10":
      for (let i = 0; i + 1 < diskCount; i += 2) if (f.has(i) && f.has(i + 1)) return false;
      return true;
  }
}

/** ค่า overhead ของ filesystem โดยประมาณ (ตามเว็บอ้างอิง) — เป็นเศษส่วน 0-1 */
export const FS_OVERHEAD: { key: string; label: string; pct: number }[] = [
  { key: "none", label: "ไม่หัก", pct: 0 },
  { key: "xfs", label: "XFS (~1%)", pct: 0.01 },
  { key: "ext4", label: "EXT4 (~2%)", pct: 0.02 },
  { key: "zfs", label: "ZFS (~3%)", pct: 0.03 },
  { key: "btrfs", label: "Btrfs (~4%)", pct: 0.04 },
];

/** TB ตามฉลาก (10^12 ไบต์) → TiB (2^40 ไบต์) ที่ DSM/Windows แสดงจริง */
export function tbToTib(tb: number): number {
  return (tb * 1e12) / 2 ** 40;
}

/** ความเร็ว rebuild เฉลี่ยที่ใช้ประมาณเวลา (MB/s) — ดิสก์ 7200 รอบ ตอนเครื่องไม่มีงานอื่น เครื่องที่มีคนใช้อยู่จะช้ากว่านี้ */
export const REBUILD_MB_PER_S = 150;
/** อัตราอ่านพลาดที่กู้ไม่ได้ตามสเปกดิสก์ชั้น NAS/enterprise: 1 ครั้งต่อ 10^15 บิต (ดิสก์ desktop ทั่วไปคือ 10^14 — แย่กว่า 10 เท่า) */
export const URE_PER_BIT = 1e-15;
/** โอกาสอ่านพลาดระหว่าง rebuild ตั้งแต่เท่านี้ขึ้นไปถือว่า "เสี่ยงสูง" */
export const REBUILD_HIGH_RISK = 0.25;

export type RebuildInfo =
  /** ชนิดที่ไม่มีการป้องกัน — ดิสก์พังแล้วไม่มีอะไรให้ rebuild */
  | { kind: "none" }
  /** ระหว่าง rebuild ยังทนดิสก์พังได้อีก `remaining` ลูก */
  | { kind: "protected"; hours: number; remaining: number }
  /** ระหว่าง rebuild ไม่เหลือการป้องกัน: ต้องอ่าน `readTb` ให้ครบโดยไม่พลาด */
  | { kind: "exposed"; hours: number; readTb: number; ureProb: number; risk: "watch" | "high" };

/**
 * สิ่งที่เกิดเมื่อดิสก์พัง 1 ลูกแล้วใส่ลูกใหม่ — เวลา rebuild โดยประมาณ และความเสี่ยงช่วงที่ไม่เหลือการป้องกัน
 * เป็นค่าประมาณจากสเปก (REBUILD_MB_PER_S, URE_PER_BIT) ไม่ใช่ค่าที่วัดจากเครื่องจริง · คืน null เมื่อชุดดิสก์ใช้กับชนิดนี้ไม่ได้
 */
export function rebuildInfo(level: RaidLevel, sizes: number[]): RebuildInfo | null {
  const r = calcRaid(level, sizes);
  if (!r.ok) return null;
  if (r.tolerance.guaranteed === 0) return { kind: "none" };
  const disks = sizes.filter((s) => Number.isFinite(s) && s > 0);
  const n = disks.length;
  const min = Math.min(...disks);
  const max = Math.max(...disks);
  const shr = level === "shr1" || level === "shr2";
  // RAID ดั้งเดิมสร้างคืนเท่าลูกเล็กสุด · SHR คิดกรณีแย่สุดคือลูกใหญ่สุดพัง
  const hours = ((shr ? max : min) * 1e12) / (REBUILD_MB_PER_S * 1e6) / 3600;
  const remaining = level === "raid6" || level === "shr2" ? 1 : level === "raid1" ? n - 2 : 0;
  if (remaining > 0) return { kind: "protected", hours, remaining };
  // ไม่เหลือการป้องกัน: RAID 5/SHR ต้องอ่านดิสก์ที่เหลือทั้งหมด · RAID 1 (2 ลูก) และ RAID 10 อ่านเฉพาะคู่ของลูกที่พัง
  const readTb = level === "raid5" ? (n - 1) * min : level === "shr1" ? r.usable : min;
  const ureProb = 1 - Math.exp(-readTb * 8e12 * URE_PER_BIT);
  return { kind: "exposed", hours, readTb, ureProb, risk: ureProb >= REBUILD_HIGH_RISK ? "high" : "watch" };
}
