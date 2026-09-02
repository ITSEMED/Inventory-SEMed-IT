import "server-only";
import { prisma } from "@/lib/prisma";
import { isEffectiveIn, isPeriodInFuture, periodsOfYear, periodLabel, type KpiCadence } from "./definitions";

/**
 * ความครบถ้วนของการกรอกบันทึก KPI ต่อปีปฏิทิน — ใช้ในรายงาน compliance (ISO ถามเรื่องนี้จริง)
 *
 * **นับตามปีปฏิทิน (ม.ค.–ธ.ค.) เสมอ ไม่ใช่ปีงบ** ตามกติกาที่ตกลงกันไว้ทั้งโมดูล KPI
 * (ดู CLAUDE.md → หัวข้อโมดูล KPI, ส่วนที่ 3 "ปีปฏิทินเท่านั้น ห้ามใช้ period=fiscal")
 * รายงาน compliance เดิมทั้งหน้าใช้ปีงบ (ต.ค.–ก.ย.) — ผู้เรียกต้องแปลงเองว่าปีงบหนึ่งคาบเกี่ยว
 * ปีปฏิทิน 2 ปี แล้วเรียกฟังก์ชันนี้แยกทีละปีปฏิทิน พร้อมติดป้ายปีปฏิทินให้ชัดในหน้าจอ
 *
 * นับเฉพาะ KPI ที่ **กรอกมือ** (`autoSourceKey = null`) เช่นเดียวกับ `pending.ts` — ข้อที่ระบบ
 * คำนวณให้อัตโนมัติไม่มีอะไรให้คน "กรอก" จึงไม่ควรนับเป็นความครบถ้วน/ไม่ครบถ้วนของคน
 */
export type KpiCompletenessRow = {
  metricId: number;
  metricKey: string;
  metricName: string;
  cadence: KpiCadence;
  due: number;
  filled: number;
  missing: { month: number; label: string }[];
};

export type KpiCompleteness = {
  year: number;
  totalDue: number;
  totalFilled: number;
  coveragePct: number;
  rows: KpiCompletenessRow[];
};

export async function getKpiCompleteness(year: number, now: Date = new Date()): Promise<KpiCompleteness> {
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

  const rows: KpiCompletenessRow[] = [];
  let totalDue = 0;
  let totalFilled = 0;

  for (const m of metrics) {
    let due = 0;
    let filled = 0;
    const missing: { month: number; label: string }[] = [];
    for (const p of periodsOfYear(year, m.cadence)) {
      if (!isEffectiveIn(m, p)) continue;
      if (isPeriodInFuture(p, m.cadence, now)) continue;
      due += 1;
      const key = `${m.id}:${p.month}`;
      if (hasEntry.has(key) || isLocked.has(key)) {
        filled += 1;
      } else {
        missing.push({ month: p.month, label: periodLabel(p, m.cadence) });
      }
    }
    if (due === 0) continue; // KPI นี้ยังไม่บังคับใช้ในปีนี้เลย — ไม่ต้องโชว์แถวว่าง
    rows.push({ metricId: m.id, metricKey: m.key, metricName: m.name, cadence: m.cadence, due, filled, missing });
    totalDue += due;
    totalFilled += filled;
  }

  return {
    year,
    totalDue,
    totalFilled,
    coveragePct: totalDue > 0 ? Math.round((totalFilled / totalDue) * 100) : 100,
    rows,
  };
}
