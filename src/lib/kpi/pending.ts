import "server-only";
import { prisma } from "@/lib/prisma";
import { isEffectiveIn, isPeriodInFuture, periodsOfYear, periodLabel, type KpiCadence } from "./definitions";

/**
 * งวด KPI ที่ถึงกำหนดแล้วแต่ยังไม่มีใครกรอก — ใช้ทำการแจ้งเตือนหมวด `kpiPending`
 *
 * ตั้งใจ**ไม่**เรียก `loadKpiYear()` ที่นี่ เพราะตัวนั้นดึงคำร้อง/ใบขอสิทธิ์/เหตุขัดข้องทั้งปีมาคำนวณ
 * ซึ่งหนักเกินไปสำหรับกระดิ่งที่โหลดทุกครั้งที่เปิดหน้า — ตรงนี้ต้องการแค่ "มีแถวค่าดิบไหม"
 *
 * นับเฉพาะ KPI ที่ **กรอกมือ** (`autoSourceKey = null`) เพราะข้อที่ระบบคำนวณให้ไม่มีอะไรให้คนกรอก
 * ถ้าเอามานับด้วยจะเตือนงานที่ไม่มีใครต้องทำ ซึ่งทำให้คนเลิกอ่านการแจ้งเตือน
 *
 * ไล่ทุกงวดที่ค้างตั้งแต่ต้นปี ไม่ใช่แค่งวดล่าสุด — ผู้ใช้บอกว่างานหนักจนลืมกรอกสะสมได้หลายเดือน
 */
export type KpiPendingItem = {
  metricId: number;
  metricKey: string;
  metricName: string;
  cadence: KpiCadence;
  year: number;
  month: number;
  periodLabel: string;
};

export async function listPendingKpiPeriods(now: Date = new Date()): Promise<KpiPendingItem[]> {
  // ปีปัจจุบันตามปฏิทินไทย (Vercel รัน UTC — ช่วง 00:00-07:00 น. ของปีใหม่จะได้ปีก่อนหน้า)
  const year = new Date(now.getTime() + 7 * 60 * 60 * 1000).getUTCFullYear();

  const [metrics, entries, locks] = await Promise.all([
    prisma.kpiMetric.findMany({
      where: { deletedAt: null, autoSourceKey: null },
      select: {
        id: true, key: true, name: true, cadence: true,
        effectiveFromYear: true, effectiveFromMonth: true,
        effectiveToYear: true, effectiveToMonth: true,
      },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.kpiEntry.findMany({ where: { periodYear: year }, select: { metricId: true, periodMonth: true } }),
    prisma.kpiPeriodLock.findMany({
      where: { periodYear: year, unlockedAt: null },
      select: { metricId: true, periodMonth: true },
    }),
  ]);

  const hasEntry = new Set(entries.map((e) => `${e.metricId}:${e.periodMonth}`));
  const isLocked = new Set(locks.map((l) => `${l.metricId}:${l.periodMonth}`));

  const out: KpiPendingItem[] = [];
  for (const m of metrics) {
    for (const p of periodsOfYear(year, m.cadence)) {
      if (!isEffectiveIn(m, p)) continue;
      if (isPeriodInFuture(p, m.cadence, now)) continue;
      const key = `${m.id}:${p.month}`;
      if (hasEntry.has(key) || isLocked.has(key)) continue;
      out.push({
        metricId: m.id,
        metricKey: m.key,
        metricName: m.name,
        cadence: m.cadence,
        year,
        month: p.month,
        periodLabel: periodLabel(p, m.cadence),
      });
    }
  }
  return out;
}
