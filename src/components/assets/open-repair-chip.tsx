import Link from "next/link";
import { Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ชิป "กำลังซ่อม" ที่อนุมานจากใบซ่อมที่ยังเปิดอยู่ — วางข้าง `<StatusBadge>` ไม่ใช่แทนที่
 *
 * ทำไมต้องมี: `Asset.status` กับใบซ่อมหลุดจากกันได้ (ซ่อมเฉพาะอะไหล่จงใจไม่แตะสถานะเครื่อง
 * และเคยมีเคสเครื่องถูกตีกลับเป็น spare ทั้งที่ใบยังเปิด) เครื่องที่อยู่ที่ร้านจริง ๆ จึงเคยขึ้น
 * ป้าย "สำรอง" เฉย ๆ โดยไม่มีอะไรบอกว่ามันไม่ได้อยู่ในคลัง
 *
 * ทำไมไม่แทนที่ป้ายสถานะ: ป้ายสถานะบอก "สถานะในทะเบียน" ชิปนี้บอก "งานซ่อมที่ค้างอยู่"
 * คนละเรื่องกัน — ถ้าแทนที่ ตัวเลขในแถบกรองสถานะด้านบนจะไม่ตรงกับที่เห็นในแถว
 *
 * `nowMs` ต้องรับเข้ามา **ห้ามเรียก `Date.now()` เอง** — component นี้ถูก SSR แล้ว hydrate
 * ถ้าอ่านนาฬิกาสองรอบจะได้คนละค่า React ทิ้ง HTML จาก server แล้วเตือน #418
 */
export function OpenRepairChip({ ticketNo, expectedReturn, nowMs, className, asLink = true }: {
  ticketNo: string;
  expectedReturn: string | Date | null;
  nowMs: number;
  className?: string;
  /** ตั้ง false เมื่ออยู่ในกล่องที่เป็น <Link> อยู่แล้ว (การ์ด) — <a> ซ้อน <a> เป็น HTML ที่ผิด */
  asLink?: boolean;
}) {
  const overdueDays = overdueDaysOf(expectedReturn, nowMs);
  const overdue = overdueDays > 0;
  const title = `ใบซ่อม ${ticketNo}${overdue ? ` — เกินกำหนดคืน ${overdueDays} วัน` : ""}`;
  const cls = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs font-medium transition-colors",
    overdue
      ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
      : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    asLink && (overdue ? "hover:bg-red-500/20" : "hover:bg-amber-500/20"),
    className,
  );
  const body = (
    <>
      <Wrench className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
      กำลังซ่อม
      {overdue && <span className="tabular-nums">· เกิน {overdueDays} วัน</span>}
    </>
  );
  if (!asLink) return <span className={cls} title={title}>{body}</span>;
  return <Link href={`/repairs/${ticketNo}`} title={title} className={cls}>{body}</Link>;
}

/** เกินกำหนดคืนมากี่วัน (0 = ยังไม่เกิน หรือไม่ได้ระบุวันคาดคืน) */
export function overdueDaysOf(expectedReturn: string | Date | null | undefined, nowMs: number): number {
  if (!expectedReturn) return 0;
  const t = new Date(expectedReturn).getTime();
  if (!Number.isFinite(t)) return 0;
  const days = Math.floor((nowMs - t) / 86400000);
  return days > 0 ? days : 0;
}
