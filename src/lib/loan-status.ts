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
  // requested/approved ทั้งคู่เป็น violet (เป็นกลาง/รอดำเนินการ) แต่ requested จางกว่า —
  // ยังไม่มีใครทำอะไรกับมัน ส่วน approved มีคนตัดสินใจแล้วแค่รอรับเครื่อง ต้องเด่นกว่า
  requested: { label: "รอตรวจ", cls: "border-violet/25 bg-violet/8 text-violet font-medium" },
  approved: { label: "อนุมัติแล้ว รอรับเครื่อง", cls: "border-violet/40 bg-violet/15 text-violet font-semibold" },
  picked_up: { label: "กำลังยืม", cls: "border-warm/40 bg-warm/15 text-warm font-semibold" },
  returned: { label: "คืนแล้ว", cls: "border-primary/40 bg-primary/15 text-primary font-semibold" },
  cancelled: { label: "ยกเลิก", cls: "border-muted-foreground/30 bg-muted text-muted-foreground font-semibold" },
};
