import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { resolveName } from "@/lib/user-names";

/**
 * แปลงข้อความ summary ใน audit log ของใบซ่อมให้คนอ่านรู้เรื่อง — pure
 * แถวเก่าถูกเขียนด้วยรหัสสถานะดิบ ("in_progress→waiting_parts") จึงต้องแปลงตอนแสดงด้วย
 * (ต้นทางแก้แล้วใน actions/repairs.ts แต่แถวที่เขียนไปก่อนหน้าแก้ไม่ได้)
 */
export function humanizeRepairAuditSummary(summary: string | null | undefined): string {
  if (!summary) return "-";
  return summary.replace(/\b(open|in_progress|waiting_parts|returned|cancelled)\b/g, (m) => REPAIR_STATUS_LABEL[m as keyof typeof REPAIR_STATUS_LABEL] ?? m);
}

/** อีเมลผู้ทำรายการ → ชื่อ (ไม่มีอีเมล = "ระบบ") */
export function auditActorName(map: Record<string, string>, email: string | null | undefined): string {
  return resolveName(map, email) ?? "ระบบ";
}
