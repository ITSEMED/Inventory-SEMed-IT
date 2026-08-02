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
export const LOAN_STATUS_META: Record<LoanStatus, { label: string; cls: string }> = {
  requested: { label: "รอตรวจ", cls: "border-sky-500/30 bg-sky-500/10 text-sky-500" },
  approved: { label: "อนุมัติแล้ว รอรับเครื่อง", cls: "border-primary/30 bg-primary/10 text-primary" },
  picked_up: { label: "กำลังยืม", cls: "border-amber-500/30 bg-amber-500/10 text-amber-500" },
  returned: { label: "คืนแล้ว", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" },
  cancelled: { label: "ยกเลิก", cls: "border-muted-foreground/30 bg-muted text-muted-foreground" },
};
