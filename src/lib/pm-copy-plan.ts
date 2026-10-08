/**
 * วางแผน "สร้างรอบถัดไป" ของ PM (ADR 0024) — pure TS ไม่ import prisma/server เพื่อให้เทสต์ได้
 * ตัดสินว่างานไหนสร้างได้/ข้ามเพราะอะไร (ใช้ทั้งตอนดูตัวอย่างและตอนสร้างจริง — กฎต้องตรงกันเสมอ)
 */

export type CopySource = {
  key: number;
  deviceName: string;
  assetId: number | null;
  /** AssetStatus ของเครื่อง (null = งานไม่ผูกอุปกรณ์ เช่น งานพื้นที่) */
  assetStatus: string | null;
};

export type CopySkip = { deviceName: string; reason: string };

/** เครื่องที่ปลดระวาง/สูญหายแล้วไม่ควรมี PM รอบใหม่ · เครื่องที่มี PM ค้างอยู่แล้ว (ยังไม่ปิด) สร้างซ้ำไม่ได้ (กฎกันซ้ำเดิมของ createPm*) */
export function planPmCopy(sources: CopySource[], openPmByAsset: Map<number, string>): { create: CopySource[]; skipped: CopySkip[] } {
  const create: CopySource[] = [];
  const skipped: CopySkip[] = [];
  const seenAssets = new Set<number>();
  for (const s of sources) {
    if (s.assetId != null) {
      if (s.assetStatus === "retired" || s.assetStatus === "transferred") {
        skipped.push({ deviceName: s.deviceName, reason: "ปลดระวางแล้ว" });
        continue;
      }
      if (s.assetStatus === "lost") {
        skipped.push({ deviceName: s.deviceName, reason: "สูญหาย" });
        continue;
      }
      const open = openPmByAsset.get(s.assetId);
      if (open) {
        skipped.push({ deviceName: s.deviceName, reason: `มีแผน PM ค้างอยู่แล้ว (${open})` });
        continue;
      }
      // รอบเดิมมีเครื่องเดียวกันซ้ำสองงาน (ข้อมูลเก่า) — สร้างรอบใหม่แค่ใบเดียว
      if (seenAssets.has(s.assetId)) {
        skipped.push({ deviceName: s.deviceName, reason: "เครื่องซ้ำในรอบเดียวกัน" });
        continue;
      }
      seenAssets.add(s.assetId);
    }
    create.push(s);
  }
  return { create, skipped };
}

const MONTHS_BY_CYCLE: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12, adhoc: 12 };

/** วันที่ที่แนะนำสำหรับรอบถัดไป (YYYY-MM-DD) — เดือน/ไตรมาส/ปี ตามรอบของแม่แบบ; วันที่เกินเดือนปลายทางปัดลงเป็นวันสุดท้ายของเดือน */
export function suggestNextDate(due: Date, cycle: string | null | undefined): string {
  const add = MONTHS_BY_CYCLE[cycle ?? ""] ?? 12;
  const y = due.getUTCFullYear();
  const m = due.getUTCMonth() + add;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const d = new Date(Date.UTC(y, m, Math.min(due.getUTCDate(), lastDay)));
  return d.toISOString().slice(0, 10);
}

/** ป้ายระยะห่างจากรอบเดิมถึงวันที่แนะนำ — ต้องตรงกับ MONTHS_BY_CYCLE ที่ suggestNextDate ใช้ (ไม่มีแม่แบบ/รายครั้ง = 1 ปี) */
export function cycleStepLabel(cycle: string | null | undefined): string {
  const add = MONTHS_BY_CYCLE[cycle ?? ""] ?? 12;
  if (add === 1) return "+1 เดือน (รายเดือน)";
  if (add === 3) return "+3 เดือน (รายไตรมาส)";
  return cycle === "yearly" ? "+1 ปี (รายปี)" : "+1 ปี";
}
