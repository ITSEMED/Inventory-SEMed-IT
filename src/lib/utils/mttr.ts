// MTTR (Mean Time To Repair) — pure ไม่มี Prisma/IO เพื่อให้เขียนเทสได้
// (รูปแบบเดียวกับ maintenance-cost.ts / vendor-scorecard.ts)

const MS_PER_DAY = 86400000;

export type MttrTicketInput = {
  /** คีย์ที่ใช้จัดกลุ่ม — ผู้เรียกเป็นคนเลือกว่าจะแยกตามร้านหรือตามหมวดอุปกรณ์ */
  groupKey: string;
  groupLabel: string;
  createdAt: Date;
  returnedDate: Date | null;
};

export type MttrStats = {
  /** null ไม่ใช่ 0 — 0 วันแปลว่า "ซ่อมเสร็จวันเดียวกัน" ซึ่งคนละเรื่องกับ "ไม่มีข้อมูล" */
  mean: number | null;
  /** ต้องมีคู่กับ mean เสมอ — ใบเดียวที่ค้าง 6 เดือนทำลายค่าเฉลี่ยทั้งชุด */
  median: number | null;
  p90: number | null;
  count: number;
};

export type MttrGroup = MttrStats & { key: string; label: string };

export type MttrReport = {
  overall: MttrStats;
  groups: MttrGroup[];
  /** ใบที่ถูกตัดออก — ต้องแสดงให้เห็น ไม่ใช่หายเงียบ */
  excluded: { notReturned: number; negative: number; total: number };
};

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function stats(days: number[]): MttrStats {
  if (days.length === 0) return { mean: null, median: null, p90: null, count: 0 };
  const sorted = [...days].sort((a, b) => a - b);
  return {
    mean: days.reduce((s, d) => s + d, 0) / days.length,
    median: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    count: days.length,
  };
}

/**
 * เวลาซ่อมเฉลี่ย แยกตามกลุ่ม — วัดจาก "วันเปิดใบ" ถึง "วันรับคืน"
 *
 * ตั้งใจไม่วัดจาก sentDate เพราะเวลาที่ผู้ใช้รอคือตั้งแต่แจ้งซ่อม ไม่ใช่ตั้งแต่ของออกจากตึก
 * (ใบที่ค้างอยู่ในมือ IT 3 วันก่อนส่งร้าน ก็เป็นเวลาที่คนใช้งานรออยู่จริง)
 */
export function buildMttrReport(tickets: MttrTicketInput[]): MttrReport {
  const excluded = { notReturned: 0, negative: 0, total: 0 };
  const byGroup = new Map<string, { label: string; days: number[] }>();
  const all: number[] = [];

  for (const t of tickets) {
    if (!t.returnedDate) { excluded.notReturned++; continue; }
    const days = (t.returnedDate.getTime() - t.createdAt.getTime()) / MS_PER_DAY;
    if (days < 0) { excluded.negative++; continue; }
    all.push(days);
    const g = byGroup.get(t.groupKey) ?? { label: t.groupLabel, days: [] };
    g.days.push(days);
    byGroup.set(t.groupKey, g);
  }
  excluded.total = excluded.notReturned + excluded.negative;

  const groups: MttrGroup[] = [...byGroup.entries()]
    .map(([key, g]) => ({ key, label: g.label, ...stats(g.days) }))
    // ช้าที่สุดขึ้นก่อน — คนอ่านรายงานนี้เพื่อหาว่าต้องไปคุยกับใคร
    .sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0));

  return { overall: stats(all), groups, excluded };
}
