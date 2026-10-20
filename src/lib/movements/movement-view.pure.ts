import { todayISOInThailand } from "@/lib/utils";

/**
 * ตรรกะของหน้า /movements ประวัติเบิก-จ่าย (ธีม nx แบบ B docs/mockups/movements-nx-minimal-b.html)
 * หน้าเดียวรวมสองแหล่ง: ความเคลื่อนไหวของอุปกรณ์ในทะเบียน (AssetMovement) และรับ-จ่ายของคลังสิ้นเปลือง (StockTransaction)
 * ไฟล์นี้ไม่แตะฐานข้อมูลและไม่อ่านเวลาปัจจุบันเอง (รับ now เข้ามา) — ใช้ได้ทั้ง server และ client
 */
export type MoveSource = "a" | "s";
export type MoveKind = "out" | "back" | "in" | "move" | "oth";

/** กลุ่มของรายการตามทิศที่ของเดิน — สีของแท่งกราฟ ป้ายชนิด และปุ่มกรองใช้ชุดนี้ชุดเดียว */
export const MOVE_KINDS: { key: MoveKind; label: string; color: string }[] = [
  { key: "out", label: "จ่ายออก", color: "var(--nx-text)" },
  { key: "back", label: "รับคืน", color: "var(--nxr-violet)" },
  { key: "in", label: "รับเข้า", color: "var(--nx-ok)" },
  { key: "move", label: "โอนย้าย", color: "var(--nx-info)" },
  { key: "oth", label: "สูญหาย · ปรับยอด · ยกเลิก", color: "var(--nx-muted)" },
];

/** ป้ายชนิดของรายการคลัง (ฝั่งอุปกรณ์ใช้ MOVEMENT_TYPE_LABEL_SHORT ของ lib/movement-type.ts) */
export const STOCK_TXN_LABEL: Record<string, string> = {
  receive: "รับเข้า", issue: "เบิก", return: "คืน", adjust: "ปรับยอด", issue_cancelled: "เบิก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก",
};

const ASSET_KIND: Record<string, MoveKind> = { assign: "out", return: "back", receive: "in", transfer: "move", relocate: "move", recode: "move", lost: "oth" };
const STOCK_KIND: Record<string, MoveKind> = { issue: "out", return: "back", receive: "in", adjust: "oth", issue_cancelled: "oth", cancel: "oth" };

export function kindOf(src: MoveSource, type: string): MoveKind {
  return (src === "a" ? ASSET_KIND : STOCK_KIND)[type] ?? "oth";
}

// ── ช่วงเวลา ──
export const MOVE_RANGES = [
  { key: "d7", label: "7 วัน", days: 7 },
  { key: "d30", label: "30 วัน", days: 30 },
  { key: "d90", label: "90 วัน", days: 90 },
  { key: "year", label: "ปีนี้", days: 0 },
] as const;
export const DEFAULT_MOVE_RANGE = "d90";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** เลื่อนวันที่ yyyy-mm-dd ไป n วัน (คิดบนปฏิทินล้วน ไม่ผ่านเขตเวลา) */
export function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type MoveRange = {
  key: string;
  /** วันแรกและวันสุดท้ายของช่วง ตามปฏิทินไทย (yyyy-mm-dd) */
  fromDay: string; toDay: string;
  /** ขอบของช่วงเป็นเวลาจริง สำหรับกรองคอลัมน์ createdAt */
  from: Date; to: Date;
};

/** แปลง query ของหน้า (?range=&from=&to=) เป็นช่วงวัน — ค่าที่ไม่รู้จักตกไปที่ 90 วันล่าสุด · ช่วงกำหนดเองที่กรอกกลับด้านถูกสลับให้ */
export function resolveMoveRange(sp: { range?: string; from?: string; to?: string }, now: Date = new Date()): MoveRange {
  const today = todayISOInThailand(now);
  let key = sp.range ?? DEFAULT_MOVE_RANGE;
  let fromDay: string, toDay = today;
  if (key === "custom" && sp.from && sp.to && ISO_DAY.test(sp.from) && ISO_DAY.test(sp.to) && !Number.isNaN(Date.parse(sp.from)) && !Number.isNaN(Date.parse(sp.to))) {
    [fromDay, toDay] = sp.from <= sp.to ? [sp.from, sp.to] : [sp.to, sp.from];
  } else if (key === "year") {
    fromDay = `${today.slice(0, 4)}-01-01`;
  } else {
    const preset = MOVE_RANGES.find((r) => r.key === key && r.days > 0) ?? MOVE_RANGES.find((r) => r.key === DEFAULT_MOVE_RANGE)!;
    key = preset.key;
    fromDay = shiftDay(today, -(preset.days - 1));
  }
  return { key, fromDay, toDay, from: new Date(`${fromDay}T00:00:00.000+07:00`), to: new Date(`${toDay}T23:59:59.999+07:00`) };
}

// ── พับรายการที่ทำเป็นชุด ──
export const BATCH_MIN = 8;
type BatchKey = { day: string; src: MoveSource; type: string; who: string };
export type MoveUnit<T> = { row: T; batch?: undefined } | { batch: T[]; row?: undefined };

/**
 * รวมแถวที่อยู่ติดกัน วันเดียวกัน ชนิดเดียวกัน คนทำคนเดียวกัน ตั้งแต่ min แถว เป็นชุดเดียว
 * (เช่นคืนอุปกรณ์ทั้งหมดของพนักงานที่ลาออก หรือการย้ายข้อมูลทีละร้อยแถว) — รายการเบิก-จ่ายปกติจะไม่ถูกกลบ
 * rows ต้องเรียงตามเวลามาแล้ว ลำดับของแถวไม่เปลี่ยน
 */
export function groupBatches<T extends BatchKey>(rows: T[], min: number = BATCH_MIN): MoveUnit<T>[] {
  const units: MoveUnit<T>[] = [];
  let run: T[] = [];
  const flush = () => {
    if (run.length >= min) units.push({ batch: run });
    else for (const row of run) units.push({ row });
    run = [];
  };
  for (const r of rows) {
    const p = run[0];
    if (p && (p.day !== r.day || p.src !== r.src || p.type !== r.type || p.who !== r.who)) flush();
    run.push(r);
  }
  flush();
  return units;
}

// ── แท่งของกราฟ ──
/**
 * แบ่งช่วง [startDay, endDay] เป็นแท่ง — แท่งละ 1 วัน ถ้าจำนวนวันไม่เกิน maxBars ไม่งั้นแท่งละ 7 วัน
 * คืนรายการของวันในแต่ละแท่ง (แท่งสุดท้ายสั้นกว่า 7 วันได้)
 */
export function chartBuckets(startDay: string, endDay: string, maxBars: number): string[][] {
  const days: string[] = [];
  for (let d = startDay; d <= endDay && days.length < 4000; d = shiftDay(d, 1)) days.push(d);
  const step = days.length > Math.max(1, maxBars) ? 7 : 1;
  const out: string[][] = [];
  for (let i = 0; i < days.length; i += step) out.push(days.slice(i, i + step));
  return out;
}
