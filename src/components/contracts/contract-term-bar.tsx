import type { CSSProperties } from "react";
import { formatDate } from "@/lib/utils";

/**
 * แถบอายุสัญญา (ธีม nx, nxcn-) — แสดงตำแหน่ง "วันนี้" บนเส้นเวลา startDate→endDate พร้อม % ที่ผ่านไปแล้ว
 * ใช้แค่ startDate/endDate/autoRenew/nowMs ที่มีอยู่แล้ว **ไม่เดาอะไรเพิ่ม** (ห้ามมี KPI ที่คำนวณจาก
 * ฟิลด์ nullable อย่าง billingCycle) · ต้องอยู่ใต้ .nasx และหน้านั้น import nx-contracts.css
 */
export function ContractTermBar({ startDate, endDate, autoRenew, nowMs }: {
  startDate: string; endDate: string; autoRenew: boolean; nowMs: number;
}) {
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const total = Math.max(end - start, 1);
  const elapsed = Math.min(Math.max(nowMs - start, 0), total);
  const pct = Math.round((elapsed / total) * 100);
  const expired = nowMs > end;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className={`nxcn-term${expired ? " bad" : pct >= 80 ? " warn" : ""}`} role="img" aria-label={`ผ่านมาแล้ว ${pct}% ของอายุสัญญา`}>
        <i style={{ "--p": `${Math.min(pct, 100)}%` } as CSSProperties} />
        {/* เส้นประท้ายแถบเป็นตัวเสริมภาพเท่านั้น — "ต่ออายุอัตโนมัติ" บอกด้วยข้อความเสมอ (DESIGN.md §6) */}
        {autoRenew && !expired && <em aria-hidden="true" />}
      </div>
      <div className="nxcn-ends">
        <span>เริ่ม {formatDate(startDate)}</span>
        <span>ผ่านมาแล้ว {pct}%</span>
        <span>สิ้นสุด {formatDate(endDate)}</span>
      </div>
    </div>
  );
}
