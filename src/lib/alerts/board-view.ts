/**
 * ตรรกะของกระดาน /alerts (ธีม nx) — pure ไม่มี React/IO จึงเทสได้
 * "ต้องลงมือวันนี้" ใช้กฎเดียวกับเลขแดงบนกระดิ่ง (redRule ใน registry + isRedTier) ห้ามเขียนกฎซ้ำที่อื่น
 */
import { ALERT_CATEGORIES, type AlertCategoryKey, type AlertCategoryMeta } from "./registry";
import { isRedTier } from "@/lib/utils/alert-throttle";

export type ViewItem = { name: string; sub: string; href: string; days?: number | null; conditionParts?: string; ackKey?: string; condHash?: string };

/** รายการที่นับเข้าเลขแดงบนกระดิ่ง เรียงตามลำดับหมวดใน registry (เร่งด่วนก่อน) */
export function todayItems<T extends ViewItem>(data: Partial<Record<AlertCategoryKey, T[]>>, redTierDays: number): { cat: AlertCategoryMeta; item: T }[] {
  const out: { cat: AlertCategoryMeta; item: T }[] = [];
  for (const cat of ALERT_CATEGORIES) {
    if (cat.redRule === "never") continue;
    for (const item of data[cat.key] ?? []) {
      if (cat.redRule === "always" || isRedTier(item.days, redTierDays)) out.push({ cat, item });
    }
  }
  return out;
}

/** จำนวนรายการในหมวดที่อยู่ในชุด "วันนี้" */
export function todayCountOf(cat: AlertCategoryMeta, items: ViewItem[], redTierDays: number): number {
  if (cat.redRule === "never") return 0;
  return cat.redRule === "always" ? items.length : items.filter((i) => isRedTier(i.days, redTierDays)).length;
}

export type AgeBucket = { key: "d30" | "d90" | "d365" | "over"; label: string; count: number };

/** ของที่เลยกำหนดแล้ว (days ติดลบ) แบ่งตามว่าค้างมานานแค่ไหน — เรียงจากเพิ่งเลยไปหาค้างนาน */
export function ageBuckets(items: ViewItem[]): AgeBucket[] {
  const b: AgeBucket[] = [
    { key: "d30", label: "ไม่เกิน 30 วัน", count: 0 },
    { key: "d90", label: "31–90 วัน", count: 0 },
    { key: "d365", label: "91–365 วัน", count: 0 },
    { key: "over", label: "เกิน 1 ปี", count: 0 },
  ];
  for (const it of items) {
    if (it.days == null) continue;
    const age = Math.abs(it.days);
    b[age <= 30 ? 0 : age <= 90 ? 1 : age <= 365 ? 2 : 3].count++;
  }
  return b;
}

/** จัดกลุ่มตามจำนวนวัน → [วัน, จำนวนรายการ] เรียงจากน้อยไปมาก (จุดบนแกนเวลา) */
export function dayGroups(days: (number | null | undefined)[]): [number, number][] {
  const m = new Map<number, number>();
  for (const d of days) if (d != null && d >= 0) m.set(d, (m.get(d) ?? 0) + 1);
  return [...m].sort((a, b) => a[0] - b[0]);
}

/** กี่วันมาแล้วนับจากวันที่ "yyyy-mm-dd" (หรือ "yyyymmdd") ถึงวันนี้ · อ่านไม่ออกคืน null */
export function daysSince(ymd: string | undefined, todayKey: string): number | null {
  const m = ymd?.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  const t = todayKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m || !t) return null;
  const a = Date.UTC(+m[1], +m[2] - 1, +m[3]), b = Date.UTC(+t[1], +t[2] - 1, +t[3]);
  return Math.round((b - a) / 86400000);
}

/**
 * KPI ค้างกรอก: นับต่อเดือนของปีล่าสุดที่มีรายการค้าง (conditionParts = "ปี-เดือน")
 * คืน counts 12 ช่อง (ม.ค.–ธ.ค.) และเดือนสุดท้ายที่มีข้อมูล เพื่อไม่วาดเดือนที่ยังมาไม่ถึง
 */
export function kpiMonthCounts(items: ViewItem[]): { year: number; counts: number[]; lastMonth: number } | null {
  const parsed = items.map((i) => i.conditionParts?.match(/^(\d{4})-(\d{1,2})$/)).filter((m): m is RegExpMatchArray => !!m);
  if (parsed.length === 0) return null;
  const year = Math.max(...parsed.map((m) => +m[1]));
  const counts = Array<number>(12).fill(0);
  let lastMonth = 0;
  for (const m of parsed) {
    if (+m[1] !== year) continue;
    const mo = +m[2];
    if (mo < 1 || mo > 12) continue;
    counts[mo - 1]++;
    if (mo > lastMonth) lastMonth = mo;
  }
  return { year, counts, lastMonth };
}
