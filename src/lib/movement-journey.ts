import { formatDate } from "@/lib/utils";

/**
 * "เส้นทางการถือครอง" ของอุปกรณ์ — ตรรกะล้วน ไม่มี Prisma/IO
 *
 * ตาราง asset_movements เก็บ from* ไว้ครบทุกแถวตั้งแต่แรก แต่ไทม์ไลน์เดิมแสดงแค่ปลายทาง
 * ทั้งที่คำถามที่คนเปิดหน้าอุปกรณ์มาถามจริง ๆ คือ "เครื่องนี้ผ่านมือใครมาบ้าง"
 */

export type Named = { fullName: string } | null | undefined;
export type NamedDept = { name: string } | null | undefined;

export type JourneyInput = {
  movementType: string;
  movementDate: Date;
  fromEmployee?: Named;
  toEmployee?: Named;
  /** ผู้เบิกแบบพิมพ์ชื่อเอง (ไม่มี FK) — ต้องนับเป็น "คน" เหมือนกัน */
  recipientName?: string | null;
  fromDepartment?: NamedDept;
  toDepartment?: NamedDept;
  fromLocation?: string | null;
  toLocation?: string | null;
};

export type JourneySide = { kind: "person" | "place"; label: string } | null;

const clean = (v: string | null | undefined): string | null => {
  const s = (v ?? "").trim();
  return s ? s : null;
};

/**
 * ต้นทาง → ปลายทาง + ข้อมูลประกอบที่เหลือ
 *
 * ลำดับความสำคัญ: คน > สถานที่ > แผนก — เพราะ "ใครถือ" ตอบคำถามได้ตรงกว่า "อยู่ตึกไหน"
 * ค่าที่ไม่มีจริงคืน null ไม่แต่งขึ้นมาเอง (เช่นรับเข้าคลังไม่มีต้นทาง)
 */
export function journeySides(m: JourneyInput): { from: JourneySide; to: JourneySide; extras: string[] } {
  const fromPerson = clean(m.fromEmployee?.fullName);
  const fromPlace = clean(m.fromLocation) ?? clean(m.fromDepartment?.name);
  const from: JourneySide = fromPerson
    ? { kind: "person", label: fromPerson }
    : fromPlace ? { kind: "place", label: fromPlace } : null;

  const toPerson = clean(m.toEmployee?.fullName) ?? clean(m.recipientName);
  const toLoc = clean(m.toLocation);
  const toDept = clean(m.toDepartment?.name);
  const to: JourneySide = toPerson
    ? { kind: "person", label: toPerson }
    : toLoc ? { kind: "place", label: toLoc }
    : toDept ? { kind: "place", label: toDept } : null;

  // เหลือจากที่ใช้เป็นปลายทางไปแล้ว — โชว์เป็นชิปจาง ๆ ต่อท้าย ไม่ซ้ำกับปลายทาง
  const extras = toPerson ? [toDept, toLoc].filter((v): v is string => v != null) : [];

  return { from, to, extras };
}

/** อักษรย่อในวงกลม — ตัวแรกของชื่อ + ตัวแรกของนามสกุล */
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).trim();
}

export type SpanRow = { id: number; movementDate: Date; voidedAt?: Date | string | null };

/**
 * "ถือครองกี่วัน" ต่อรายการ = ผลต่างกับรายการที่เก่ากว่าถัดไป
 *
 * รับลิสต์ที่เรียงใหม่→เก่า (ลำดับเดียวกับที่หน้าอุปกรณ์แสดง) และ**นับเฉพาะแถวที่ยังไม่ถูกยกเลิก**
 * ไม่งั้นตัวเลขจะถูกคำนวณจากแถวที่ไม่มีผลแล้ว · null = ไม่มีอะไรให้เทียบ (รายการแรกสุด)
 */
export function holdSpans(rowsNewestFirst: SpanRow[]): Map<number, number | null> {
  const live = rowsNewestFirst.filter((r) => !r.voidedAt);
  const out = new Map<number, number | null>();
  live.forEach((r, i) => {
    const prev = live[i + 1];
    out.set(r.id, prev ? Math.round((r.movementDate.getTime() - prev.movementDate.getTime()) / 86400000) : null);
  });
  return out;
}

/**
 * ข้อความกำกับเมื่อ "วันที่เกิดเหตุ" กับ "วันที่คีย์เข้าระบบ" ไม่ตรงกัน
 *
 * เวลาที่แสดงบนไทม์ไลน์มาจาก `createdAt` (ตอนคีย์) เพราะ `movementDate` เป็น @db.Date ไม่มีเวลา
 * ถ้าคีย์ย้อนหลังแล้วไม่กำกับ ผู้ใช้จะเข้าใจว่าเหตุเกิดตอนเวลานั้นจริง
 */
export function backdatedNote(movementDate: Date, createdAt: Date | null | undefined): string | null {
  if (!createdAt) return null;
  const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (ymd(movementDate) === ymd(createdAt)) return null;
  return `บันทึก ${formatDate(createdAt)}`;
}

export type CustodyKind = "user" | "stock" | "shop" | "end";
export type CustodySegment = { kind: CustodyKind; label: string; days: number; current: boolean };
export type CustodyRow = { movementType: string; movementDate: Date; who?: string | null };

const DAY_MS = 86_400_000;
const CUSTODY_AFTER: Record<string, CustodyKind> = {
  assign: "user", transfer: "user", repair_out: "shop", repair_in: "stock", return: "stock", receive: "stock", retire: "end", lost: "end",
};
const CUSTODY_LABEL: Record<CustodyKind, string> = { user: "ผู้ใช้", stock: "คลัง", shop: "ร้านซ่อม", end: "สิ้นสุด" };

/**
 * สายการถือครอง — เครื่องอยู่กับใคร/ที่ไหน นานกี่วัน ตั้งแต่รายการแรกถึงวันนี้ (แถบตามสัดส่วนเวลาในแท็บประวัติ)
 *
 * รับรายการที่ยังมีผล (ไม่นับที่ยกเลิก) ลำดับใดก็ได้ · ช่วงหนึ่ง = จากรายการหนึ่งถึงรายการถัดไป (รายการสุดท้ายถึง `nowMs`)
 * ช่วงติดกันที่เป็นคนเดียวกัน/ที่เดียวกันรวมเป็นช่วงเดียว · ปลดระวาง/สูญหายจบสาย ไม่ลากต่อถึงวันนี้
 * คืน [] เมื่อไม่มีรายการ หรือทั้งสายสั้นกว่า 1 วัน (ไม่มีสัดส่วนให้วาด)
 */
export function custodySegments(rows: CustodyRow[], nowMs: number): CustodySegment[] {
  const sorted = rows.filter((r) => CUSTODY_AFTER[r.movementType]).sort((a, b) => a.movementDate.getTime() - b.movementDate.getTime());
  if (sorted.length === 0) return [];
  const out: CustodySegment[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const kind = CUSTODY_AFTER[r.movementType];
    if (kind === "end") break;
    const until = sorted[i + 1]?.movementDate.getTime() ?? nowMs;
    const days = Math.max(0, Math.round((until - r.movementDate.getTime()) / DAY_MS));
    const label = kind === "user" ? (r.who?.trim() || CUSTODY_LABEL.user) : CUSTODY_LABEL[kind];
    const last = out[out.length - 1];
    if (last && last.kind === kind && last.label === label) last.days += days;
    else out.push({ kind, label, days, current: false });
  }
  if (out.reduce((s, x) => s + x.days, 0) < 1) return [];
  const ended = sorted.some((r) => CUSTODY_AFTER[r.movementType] === "end");
  if (!ended && out.length > 0) out[out.length - 1].current = true;
  return out;
}

/** ระยะเวลาเป็นคำสำหรับสรุปสายการถือครอง: "12 วัน" · "5 เดือน" · "1 ปี 7 เดือน" */
export function custodySpanLabel(days: number): string {
  if (days < 31) return `${days} วัน`;
  const months = Math.floor(days / 30.44);
  const y = Math.floor(months / 12), m = months % 12;
  return y === 0 ? `${m} เดือน` : m === 0 ? `${y} ปี` : `${y} ปี ${m} เดือน`;
}
