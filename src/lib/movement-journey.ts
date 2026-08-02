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
