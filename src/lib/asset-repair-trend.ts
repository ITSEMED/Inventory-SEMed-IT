// แนวโน้มงานซ่อม/บำรุง + ค่าใช้จ่ายรายเดือนของอุปกรณ์ชิ้นเดียว — pure ไม่มี Prisma/IO เพื่อเขียนเทสได้
// (รูปแบบเดียวกับ maintenance-cost.ts / mttr.ts) ห้ามใส่ "use client"/"use server"/"server-only"
// เพราะทั้ง server page และไฟล์เทสต์ต้อง import ได้ตรงๆ

import { TH_TIME_ZONE } from "@/lib/utils";
import type { AssetRepairHistoryRows } from "@/lib/queries/asset-repair-cost";

export type TrendPoint = { key: string; label: string; count: number; cost: number };

const MONTHS = 12;
/** เขตเวลาไทยคงที่ตลอดปี ไม่มี DST — แปลง instant → "ปี/เดือนตามปฏิทินไทย" ด้วยการบวก offset ตรง ๆ
 *  (รูปแบบเดียวกับ business-hours.ts `thParts` — ห้ามใช้ toLocaleString ในลูปคำนวณ เพราะพึ่งพา ICU
 *  ของ runtime ที่อาจต่างกันระหว่าง dev/prod) */
const TH_OFFSET_MS = 7 * 60 * 60 * 1000;

function thYearMonth(d: Date): { year: number; month: number } {
  const th = new Date(d.getTime() + TH_OFFSET_MS);
  return { year: th.getUTCFullYear(), month: th.getUTCMonth() }; // month: 0-11
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

/** ป้ายเดือนแบบย่อภาษาไทย — ใช้แค่ปี/เดือน (ไม่ใช่ instant จริง) จึงไม่ต้องกังวลเรื่อง timezone ของ
 *  toLocaleDateString เอง แต่ยังคง `timeZone: TH_TIME_ZONE` ไว้ตามกฎ ui-conventions.test.ts */
function monthLabel(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString("th-TH", {
    month: "short",
    timeZone: TH_TIME_ZONE,
  });
}

/**
 * รวมงานซ่อม/บำรุง/เปลี่ยนวัสดุสิ้นเปลืองของเครื่องหนึ่งเป็นแนวโน้มรายเดือนย้อนหลัง `MONTHS` เดือน
 * (นับรวมเดือนปัจจุบัน) กติกาการนับต้องตรงกับ `mergeRepairAggregate()` เป๊ะ:
 * - count = ใบซ่อมทุกใบ + maintenance visit ที่ kind="corrective" เท่านั้น (preventive ไม่นับครั้ง)
 * - cost  = ค่าใบซ่อม + ค่า visit ทั้ง corrective และ preventive + ค่าวัสดุสิ้นเปลือง (แบต/หมึก)
 * - วัสดุสิ้นเปลืองนับเป็นค่าใช้จ่ายอย่างเดียว ไม่นับเป็น "ครั้งซ่อม"
 * - ค่า null (ใบยังไม่ปิด/ยังไม่กรอกราคา) = ฿0 แต่ยังนับเป็น 1 ครั้ง
 * รับ `nowMs` เข้ามาแทนเรียก Date.now() ข้างในตามกฎ DESIGN.md ข้อ 7 (ห้ามอ่านเวลาระหว่าง render)
 */
export function buildAssetRepairTrend(rows: AssetRepairHistoryRows, nowMs: number): TrendPoint[] {
  const { year: nowYear, month: nowMonth } = thYearMonth(new Date(nowMs));
  // เดือนแรกของช่วง = (เดือนปัจจุบัน - 11 เดือน) — เดินถอยหลังเป็นค่า absolute month index กันเดือน/ปี
  // ติดลบพลาด (เช่น ม.ค. - 11 เดือน ต้องได้ ก.พ. ปีก่อน)
  const startAbs = nowYear * 12 + nowMonth - (MONTHS - 1);

  const points: TrendPoint[] = [];
  const indexByKey = new Map<string, number>();
  for (let i = 0; i < MONTHS; i++) {
    const abs = startAbs + i;
    const year = Math.floor(abs / 12);
    const month = ((abs % 12) + 12) % 12;
    const key = monthKey(year, month);
    indexByKey.set(key, points.length);
    points.push({ key, label: monthLabel(year, month), count: 0, cost: 0 });
  }

  function add(date: Date, count: number, cost: number) {
    const { year, month } = thYearMonth(date);
    const idx = indexByKey.get(monthKey(year, month));
    if (idx == null) return; // นอกช่วง 12 เดือน — ไม่นับ
    points[idx].count += count;
    points[idx].cost += cost;
  }

  for (const t of rows.tickets) {
    add(t.createdAt, 1, t.cost ?? 0);
  }
  for (const v of rows.visits) {
    add(v.visitDate, v.kind === "corrective" ? 1 : 0, v.totalCost ?? 0);
  }
  for (const c of rows.consumables) {
    add(c.replacedDate, 0, c.price ?? 0);
  }

  return points;
}
