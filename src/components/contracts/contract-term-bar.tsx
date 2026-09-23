import { formatDate } from "@/lib/utils";

/**
 * แถบอายุสัญญา — แสดงตำแหน่ง "วันนี้" บนเส้นเวลา startDate→endDate พร้อม % ที่ผ่านไปแล้ว
 * ใช้แค่ startDate/endDate/autoRenew/nowMs ที่มีอยู่แล้ว **ไม่เดาอะไรเพิ่ม** (ห้ามมี KPI ที่คำนวณจาก
 * ฟิลด์ nullable อย่าง billingCycle — ดู §กติกาหน้าตาในแผน)
 */
export function ContractTermBar({ startDate, endDate, autoRenew, nowMs }: {
  startDate: string; endDate: string; autoRenew: boolean; nowMs: number;
}) {
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const now = nowMs;
  const total = Math.max(end - start, 1);
  const elapsed = Math.min(Math.max(now - start, 0), total);
  const pct = Math.round((elapsed / total) * 100);
  const daysLeft = Math.ceil((end - now) / 86400000);
  const expired = daysLeft < 0;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
        <span>{formatDate(startDate)}</span>
        <span className="font-medium text-foreground">
          {expired ? `หมดอายุแล้ว ${Math.abs(daysLeft)} วัน` : `เหลือ ${daysLeft} วัน (ผ่านมาแล้ว ${pct}% ของอายุสัญญา)`}
        </span>
        <span className="flex items-center gap-1">
          {formatDate(endDate)}
          {autoRenew && <span className="whitespace-nowrap text-primary">+ ต่ออายุอัตโนมัติ</span>}
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full ${expired ? "bg-destructive" : pct >= 80 ? "bg-warm" : "bg-primary"}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
        {/* เส้นประต่อท้ายแทบเห็นได้ยากถ้าสัญญายาว — ป้ายข้อความด้านบนเป็นตัวสื่อหลักของ "ต่ออายุอัตโนมัติ"
            เส้นนี้เป็นแค่ตัวเสริมภาพ ไม่ใช่ตัวสื่อสถานะเพียงอย่างเดียว (DESIGN.md §6) */}
        {autoRenew && !expired && (
          <div className="absolute right-0 top-0 h-full w-2 border-l-2 border-dashed border-primary/60" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
