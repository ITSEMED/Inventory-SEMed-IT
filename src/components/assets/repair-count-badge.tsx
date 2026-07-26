import { Wrench } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

/**
 * ป้าย "ซ่อม N ครั้ง" ที่ใช้ซ้ำทั้งระบบ (ตารางอุปกรณ์ทุกหมวด · หน้ารายละเอียด · ตัวเลือกอุปกรณ์ตอนเปิดใบซ่อม)
 * n มาจากแหล่งเดียว (getAssetRepairAggregates) เสมอ เพื่อไม่ให้ตัวเลขต่างกันในแต่ละหน้า
 */
export function RepairCountBadge({ n, cost }: { n: number; cost?: number }) {
  if (!n) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-2xs font-medium text-emerald-500">
        <Wrench className="h-2.5 w-2.5" aria-hidden="true" /> ยังไม่เคยซ่อม
      </span>
    );
  }
  const hot = n >= 3;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-semibold ${hot ? "bg-red-500/15 text-red-500" : "bg-amber-500/15 text-amber-600 dark:text-amber-400"}`}
    >
      <Wrench className="h-2.5 w-2.5" aria-hidden="true" />
      ซ่อม {n} ครั้ง{cost != null && cost > 0 ? ` · ${formatCurrency(cost)}` : ""}
      {hot ? " ⚠" : ""}
    </span>
  );
}
