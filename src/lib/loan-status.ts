import type { LoanStatus } from "@prisma/client";

/**
 * ป้าย + สีของสถานะใบยืม — **แหล่งเดียว** ใช้ได้ทั้งฝั่ง server และ client
 *
 * เดิมค่านี้ประกาศอยู่ใน components/loans/loans-view.tsx ซึ่งเป็นโมดูล "use client"
 * แล้วหน้า /loans/[loanNo] (server component) import ข้ามเส้นมา dot ใช้ →
 * React throw ทั้งหน้า เพราะค่าที่ export จากโมดูล client ไม่ใช่อ็อบเจ็กต์จริง
 * แต่เป็น client reference ("Cannot access X.Y on the server")
 *
 * วางไว้ใน lib/ ตามแบบเดียวกับ repair-status.ts เพื่อไม่ให้เกิดซ้ำ
 * — มีเทสต์ src/lib/client-boundary.test.ts กันการถอยหลังไว้แล้ว
 */
/**
 * สีต้องแยกจากกันชัดเจนพอที่จะดูออกโดยไม่ต้องอ่านข้อความ — เดิม "approved" ใช้โทน primary
 * ซึ่งจางกลืนกับพื้นหลังธีมมืด และ "picked_up" (amber) ก็ซ้ำกับสีปุ่ม "ส่งมอบเครื่อง" ใน
 * ActiveActions (loans-view.tsx) ทำให้แยกไม่ออกว่าอันไหนคือสถานะ อันไหนคือปุ่มกด
 */
export const LOAN_STATUS_META: Record<LoanStatus, { label: string; cls: string }> = {
  requested: { label: "รอตรวจ", cls: "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold" },
  approved: { label: "อนุมัติแล้ว รอรับเครื่อง", cls: "border-violet-500/40 bg-violet-500/15 text-violet-600 dark:text-violet-400 font-semibold" },
  picked_up: { label: "กำลังยืม", cls: "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold" },
  returned: { label: "คืนแล้ว", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold" },
  cancelled: { label: "ยกเลิก", cls: "border-muted-foreground/30 bg-muted text-muted-foreground font-semibold" },
};
