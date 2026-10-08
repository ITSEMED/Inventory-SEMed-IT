/**
 * กติกาการเปลี่ยนสถานะอุปกรณ์ (Business Rule 2/3) — โมดูลบริสุทธิ์ ไม่มี "use server"
 * เพราะไฟล์ actions ("use server") export ได้แต่ async function เท่านั้น const/function ธรรมดา
 * export ไม่ได้ (build error "Server Actions must be async functions")
 */
export type StatusValue = "active" | "spare" | "repair" | "retired" | "lost" | "transferred";
export type MoveType = "assign" | "return" | "receive" | "lost" | "repair_out" | "repair_in" | "retire" | "transfer_out";

/** สถานะ → ชนิด movement (ให้ทุกการเปลี่ยนสถานะลงประวัติเสมอ — Business Rule 3) */
export const STATUS_MOVE: Record<StatusValue, MoveType> = {
  active: "assign", spare: "return", repair: "repair_out", retired: "retire", lost: "lost", transferred: "transfer_out",
};

/** สถานะที่ "ไม่มีผู้ถือครอง" → ต้องล้าง assignedTo (Business Rule 2) */
export function clearsOwner(status: StatusValue): boolean {
  return status === "spare" || status === "retired" || status === "lost" || status === "transferred";
}
