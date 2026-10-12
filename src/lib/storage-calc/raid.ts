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
