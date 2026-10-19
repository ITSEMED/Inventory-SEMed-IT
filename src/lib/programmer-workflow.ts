import type { KanbanColumn } from "@/components/kanban/kanban-board";

/**
 * ขั้นตอนงานของบอร์ดโปรแกรมเมอร์ (HIS/CRM) — **แยกจาก COLUMNS ของ /repairs/requests โดยเจตนา**
 * (ดู CLAUDE.md — "แยกหน้า HIS/CRM") งานซ่อมฮาร์ดแวร์มี "รออะไหล่"/"ส่งซ่อมอยู่" ที่ไม่มีความหมาย
 * กับบั๊กซอฟต์แวร์เลย ในทางกลับกัน HIS/CRM ก็ไม่มีอะไหล่ ไม่มีร้านซ่อม แต่มีขั้น "รอทดสอบ/ยืนยัน"
 * ที่ฝั่ง IT ไม่มี (โปรแกรมเมอร์แก้เสร็จเองทั้งหมด ไม่มี vendor ภายนอก — ยืนยันกับผู้ใช้แล้ว)
 *
 * ใช้ enum ค่า `testing` ใหม่ (migration 20260905150000) — คุมไว้ที่ actions/repair-requests.ts
 * ว่าใช้ได้เฉพาะคำร้อง non-it_support เท่านั้น (กลับด้านกับ guard ของ "waiting_parts")
 */
export type ProgrammerStatus = "new" | "reviewing" | "testing" | "closed";

export const PROGRAMMER_COLUMNS: readonly KanbanColumn<ProgrammerStatus>[] = [
  { key: "new", label: "ใหม่", accent: "rose", hint: "ยังไม่มีใครรับ" },
  { key: "reviewing", label: "กำลังแก้ไข", accent: "amber", hint: "กำลังดำเนินการ" },
  { key: "testing", label: "รอทดสอบ/ยืนยัน", accent: "sky", hint: "แก้เสร็จแล้ว รอผู้แจ้งยืนยัน" },
  { key: "closed", label: "ปิดแล้ว", accent: "emerald", hint: "จบงานแล้ว" },
] as const;

export const PROGRAMMER_COLUMN_BY_KEY = Object.fromEntries(
  PROGRAMMER_COLUMNS.map((c) => [c.key, c])
) as Record<ProgrammerStatus, KanbanColumn<ProgrammerStatus>>;

/** ทุกสถานะแก้ได้จากบอร์ดนี้ตรงๆ — ไม่มีสถานะพิเศษแบบ "converted" ที่ต้องล็อกไว้ (ไม่มีขั้นเปิดใบซ่อม) */
export const PROGRAMMER_EDITABLE_STATUSES: readonly ProgrammerStatus[] = ["new", "reviewing", "testing", "closed"];

/** สถานะดิบ (รวม on_hold เลิกใช้/ค่าแปลกที่ไม่ควรเกิด) → คอลัมน์บนบอร์ดโปรแกรมเมอร์ */
export function programmerColumnOf(status: string): ProgrammerStatus {
  switch (status) {
    case "new": return "new";
    case "reviewing": return "reviewing";
    case "testing": return "testing";
    default: return "closed";
  }
}

/** ยังต้องให้โปรแกรมเมอร์ลงมือทำอยู่ (ใช้จัดลำดับ triage + นับ SLA) — testing ไม่นับ เหมือนที่
 *  "converted" ไม่นับใน OPENISH_STATUSES ของบอร์ด IT: งานส่งมอบแล้ว รอผู้แจ้งยืนยันเท่านั้น
 *  ไม่ใช่ความล่าช้าของโปรแกรมเมอร์อีกต่อไป */
export const PROGRAMMER_OPENISH_STATUSES: readonly string[] = ["new", "reviewing"];
export const isProgrammerOpenish = (status: string) => PROGRAMMER_OPENISH_STATUSES.includes(status);

/** stream ที่ใช้ workflow ของโปรแกรมเมอร์ — หน้าไหนที่ใช้ร่วมกันทั้ง IT และ HIS/CRM
 *  (เช่นหน้ารายละเอียดคำร้อง /repairs/requests/[id]) ต้องเช็คด้วยตัวนี้ก่อนเลือกชุดขั้นตอน/สถานะ
 *  ⚠️ ไม่ hardcode "his"/"crm" ที่อื่นอีก — เพิ่ม stream ใหม่ของโปรแกรมเมอร์ให้เติมที่นี่ที่เดียว */
export const PROGRAMMER_STREAM_CODES = ["his", "crm", "facility"] as const;
export type ProgrammerStreamCode = (typeof PROGRAMMER_STREAM_CODES)[number];
export const isProgrammerStream = (streamCode: string): streamCode is ProgrammerStreamCode =>
  (PROGRAMMER_STREAM_CODES as readonly string[]).includes(streamCode);

/** stream ที่ตัวชี้วัด KPI P1 (p1_ack_sla) รวมเป็นก้อนเดียว — **ไม่ใช่** ทุก stream ของโปรแกรมเมอร์:
 *  "facility" (ระบบ รปภ/แม่บ้าน/ยานพาหนะ เพิ่ม 2569-10-19) ใช้ขั้นตอนเดียวกันแต่ไม่อยู่ใน P1
 *  ค่าที่ KPI ใช้จริงคือ KpiMetric.streamCodes ในฐานข้อมูล — ตัวนี้ใช้แค่หน้ารายงาน/ประวัติที่โชว์เลข P1 คู่กัน */
export const P1_STREAM_CODES: readonly string[] = ["his", "crm"];
export const isP1Stream = (streamCode: string) => P1_STREAM_CODES.includes(streamCode);

/**
 * กระดานปฏิบัติการของ stream หนึ่ง ๆ — **แหล่งเดียวของทั้งระบบ** (ปุ่ม "กลับ" ในหน้ารายละเอียดคำร้อง,
 * การ์ดบน /service-desk-overview, ลิงก์ในแจ้งเตือน) เดิมปุ่ม "กลับ" hardcode `/repairs/requests` ไว้
 * ทุกกรณี — โปรแกรมเมอร์เปิดใบ HIS จาก /his แล้วกดกลับจะหลุดไปโผล่บอร์ดของทีม IT ทุกครั้ง
 *
 * stream ที่ไม่รู้จัก (เพิ่มใหม่ทีหลังแต่ยังไม่มีหน้าของตัวเอง) ตกไปที่บอร์ด IT เหมือนเดิม
 */
const STREAM_BOARD_HREF: Record<string, string> = {
  it_support: "/repairs/requests",
  his: "/his",
  crm: "/crm",
  facility: "/facility",
};
export const streamBoardHref = (streamCode: string) => STREAM_BOARD_HREF[streamCode] ?? "/repairs/requests";

/** ขั้นตอน (stepper) ในหน้ารายละเอียดคำร้องของ HIS/CRM — คู่ขนานกับ WORKFLOW_STEPS ของบอร์ด IT
 *  เดิมหน้ารายละเอียดใช้ WORKFLOW_STEPS ของ IT กับทุก stream ทำให้คำร้อง HIS ที่อยู่สถานะ "รอทดสอบ"
 *  ถูก stepIndexOf() ตีกลับเป็น 0 = โชว์ว่ายังเป็น "ใหม่" (ผิด) แถมโชว์ขั้น "รออะไหล่/ส่งซ่อมอยู่"
 *  ที่ไม่มีทางเกิดกับงานซอฟต์แวร์ — เจอตอนทดสอบ mockup จริง 2569-09-05 */
export const PROGRAMMER_WORKFLOW_STEPS: { key: ProgrammerStatus; label: string }[] = [
  { key: "new", label: "ใหม่" },
  { key: "reviewing", label: "กำลังแก้ไข" },
  { key: "testing", label: "รอทดสอบ" },
  { key: "closed", label: "ปิดงาน" },
];

export function programmerStepIndexOf(status: string): number {
  const idx = PROGRAMMER_WORKFLOW_STEPS.findIndex((s) => s.key === status);
  // on_hold (เลิกใช้) และค่าแปลกอื่น ๆ → ถือว่าอยู่ขั้น "กำลังแก้ไข" เหมือนที่ IT ตี on_hold เป็น reviewing
  return idx === -1 ? 1 : idx;
}
