/**
 * ตัวเลือกลักษณะงานกราฟิก — ตายตัวในโค้ด (ไม่มีตารางตั้งค่าแบบ TicketField ให้ DesignRequest
 * เหมือน RepairRequest) แยกไฟล์นี้ออกจาก api/design-request/route.ts โดยตั้งใจ — route.ts import
 * โมดูลฝั่ง Node (prisma, track-token-server ที่ใช้ node:crypto) การให้ client component
 * (design-request-form.tsx) import ค่าคงที่จากไฟล์เดียวกันจะดึงโมดูลเหล่านั้นลง client bundle ไปด้วย
 * (เจอจริงจาก client-boundary.test.ts — bundler พัง แต่ tsc มองไม่เห็นปัญหานี้)
 */
export const DESIGN_WORK_TYPES = ["ป้ายไวนิล", "Infographic", "เสื้อ", "กล่องขนม", "สติกเกอร์", "โปสเตอร์", "ตัดต่อคลิป", "อื่นๆ"] as const;
